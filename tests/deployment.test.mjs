import { test } from "node:test";
import assert from "node:assert/strict";
import { GitHubContentProvider } from "../worker/cms/github.js";
import { contentApi } from "../worker/cms/api.js";
const saved = "a".repeat(40),
  live = "b".repeat(40);
function provider(transport, check = false) {
  const github = new GitHubContentProvider(
    {
      GITHUB_OWNER: "owner",
      GITHUB_REPO: "repo",
      GITHUB_BRANCH: "main",
      ...(check ? { GITHUB_DEPLOYMENT_CHECK: "Production" } : {}),
    },
    transport,
  );
  github.accessToken = "content-token";
  github.expires = Date.now() + 3600000;
  github.createToken = async (checks) =>
    checks ? "checks-token" : "content-token";
  return github;
}
test("identical SHA verifies without any GitHub call or check-run permission", async () => {
  const github = provider(() => {
    throw Error("must not call GitHub");
  }, true);
  assert.equal((await github.deployment(saved, saved)).state, "deployed");
});
for (const [comparison, state] of [
  ["identical", "deployed"],
  ["ahead", "deployed"],
  ["behind", "pending"],
  ["diverged", "unverified"],
]) {
  test(`compare ${comparison} maps to ${state} with saved as base and live as head`, async () => {
    const urls = [];
    const github = provider(async (url, options) => {
      urls.push(url);
      assert.equal(options.headers.Authorization, "Bearer content-token");
      return Response.json({ status: comparison });
    });
    const result = await github.deployment(saved, live);
    assert.equal(result.state, state);
    assert.equal(result.sha, saved);
    assert.equal(result.liveSha, live);
    assert.deepEqual(urls, [
      `https://api.github.com/repos/owner/repo/compare/${saved}...${live}?per_page=1`,
    ]);
    if (comparison === "ahead")
      assert.match(result.message, /includes.*newer commits/);
  });
}
test("verified newer builds bypass optional checks, including stale failures", async () => {
  let calls = 0;
  const github = provider(async (url) => {
    calls++;
    assert.ok(url.includes("/compare/"));
    return Response.json({ status: "ahead" });
  }, true);
  assert.equal((await github.deployment(saved, live)).state, "deployed");
  assert.equal(calls, 1);
});
test("successful comparisons are shared concurrently, cached per pair, and bounded", async () => {
  let calls = 0;
  const github = provider(async () => {
    calls++;
    await Promise.resolve();
    return Response.json({ status: "ahead" });
  });
  const results = await Promise.all([
    github.deployment(saved, live),
    github.deployment(saved, live),
  ]);
  assert.ok(results.every((r) => r.state === "deployed"));
  assert.equal(calls, 1);
  await github.deployment(saved, live);
  assert.equal(calls, 1);
  for (let i = 1; i <= 101; i++)
    await github.deployment(saved, i.toString(16).padStart(40, "0"));
  assert.equal(github.comparisons.size, 100);
  await github.deployment(saved, live);
  assert.equal(calls, 103, "Evicted pairs can be checked again");
});
test("API failures and unavailable comparison data fail safely without poisoning cache", async () => {
  for (const value of [null, {}, { status: "unknown" }, 404, 429, 503]) {
    let fail = true,
      calls = 0;
    const github = provider(async () => {
      calls++;
      return fail
        ? typeof value === "number"
          ? new Response("", { status: value })
          : Response.json(value)
        : Response.json({ status: "ahead" });
    });
    const result = await github.deployment(saved, live);
    assert.equal(result.state, "unverified");
    assert.match(result.message, /comparison is unavailable/);
    assert.equal(github.comparisons.size, 0);
    const previous = calls;
    fail = false;
    assert.equal((await github.deployment(saved, live)).state, "deployed");
    assert.equal(calls, previous + 1);
  }
});
test("missing or malformed live revisions make no comparison request", async () => {
  const github = provider(() => {
    throw Error("must not fetch");
  });
  for (const value of [null, undefined, "", "../main", "short"])
    assert.equal((await github.deployment(saved, value)).state, "unverified");
  await assert.rejects(
    () => github.deployment("../main", live),
    (error) => error.status === 400,
  );
});
test("behind/diverged ancestry stays authoritative while optional check progress and failures remain visible", async () => {
  for (const status of ["behind", "diverged"])
    for (const conclusion of ["success", "failure"]) {
      const github = provider(
        async (url) =>
          Response.json(
            url.includes("/compare/")
              ? { status }
              : {
                  check_runs: [
                    {
                      id: 1,
                      name: "Production",
                      head_sha: saved,
                      status: "completed",
                      conclusion,
                    },
                  ],
                },
          ),
        true,
      );
      const result = await github.deployment(saved, live);
      assert.equal(
        result.state,
        status === "behind" ? "pending" : "unverified",
      );
      assert.equal(
        result.checkState,
        conclusion === "failure" ? "failed" : "built",
      );
      assert.match(
        result.message,
        conclusion === "failure"
          ? /failed or was cancelled/
          : /Build check succeeded/,
      );
    }
});
test("comparison outages preserve optional checks; check outages preserve pending ancestry", async () => {
  const github = provider(
    async (url) =>
      url.includes("/compare/")
        ? new Response("", { status: 404 })
        : Response.json({
            check_runs: [
              {
                id: 1,
                name: "Production",
                head_sha: saved,
                status: "completed",
                conclusion: "failure",
              },
            ],
          }),
    true,
  );
  assert.equal((await github.deployment(saved, live)).state, "failed");
  const broken = provider(
    async (url) =>
      url.includes("/compare/")
        ? Response.json({ status: "behind" })
        : new Response("", { status: 403 }),
    true,
  );
  const result = await broken.deployment(saved, live);
  assert.equal(result.state, "pending");
  assert.match(result.message, /Build-check status is also unavailable/);
  const rateLimited = provider(async (url) => {
    assert.ok(url.includes("/compare/"));
    return new Response("", { status: 429 });
  }, true);
  assert.equal((await rateLimited.deployment(saved, live)).state, "unverified");
});
test("deployment endpoint verifies an ancestor against the current bound live assets", async () => {
  const github = provider(async () => Response.json({ status: "ahead" }));
  const response = await contentApi(
    new Request(
      `https://example.com/api/admin/content/deployment?sha=${saved}`,
    ),
    { ASSETS: { fetch: async () => Response.json({ commit: live }) } },
    github,
  );
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.state, "deployed");
  assert.equal(result.liveSha, live);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
});
