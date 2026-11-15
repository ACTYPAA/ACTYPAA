import { test } from "node:test";
import assert from "node:assert/strict";
import {
  GitHubContentProvider,
  ContentError,
  classifyDeployment,
} from "../worker/cms/github.js";
import { contentApi } from "../worker/cms/api.js";
import {
  formatMarkdown,
  writeRecovery,
  readRecovery,
  clearRecovery,
  recoveryKey,
} from "../src/lib/editor.js";
const sha = "a".repeat(40),
  other = "b".repeat(40);
const document = {
  metadata: {
    title: "Community event",
    description: "Join us",
    published: "2026-11-12",
    date: "2027-01-01",
    draft: true,
  },
  body: "## Hello",
};
const env = {
  GITHUB_OWNER: "owner",
  GITHUB_REPO: "repo",
  GITHUB_BRANCH: "main",
};
function provider(transport, extra = {}) {
  const value = new GitHubContentProvider({ ...env, ...extra }, transport);
  value.accessToken = "test-token";
  value.expires = Date.now() + 3600000;
  return value;
}
function storage() {
  const data = new Map();
  return {
    getItem: (key) => data.get(key),
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  };
}
test("recovery preserves metadata, Markdown and the original SHA without committing", () => {
  const local = storage(),
    post = { id: "hello", sha, ...document };
  writeRecovery(local, "events", post, "baseline");
  assert.deepEqual(readRecovery(local, "events").post, post);
  assert.equal(readRecovery(local, "fundraising"), null);
  clearRecovery(local, "events");
  assert.equal(readRecovery(local, "events"), null);
});
test("invalid, expired or unavailable recovery storage is handled safely", () => {
  const local = storage();
  local.setItem(recoveryKey("events"), "broken json");
  assert.equal(readRecovery(local, "events"), null);
  local.setItem(
    recoveryKey("events"),
    JSON.stringify({
      version: 1,
      post: { id: "x", ...document },
      baseline: "",
      savedAt: 1,
    }),
  );
  assert.equal(readRecovery(local, "events"), null);
  assert.equal(local.getItem(recoveryKey("events")), undefined);
  local.setItem(
    recoveryKey("events"),
    JSON.stringify({
      version: 1,
      post: { id: "x", body: "x", metadata: { title: "x" } },
      baseline: "",
      savedAt: Date.now(),
    }),
  );
  assert.equal(readRecovery(local, "events"), null);
  assert.equal(
    readRecovery(
      {
        getItem() {
          throw Error("denied");
        },
      },
      "events",
    ),
    null,
  );
  assert.throws(() =>
    writeRecovery(
      {
        setItem() {
          throw Error("quota");
        },
      },
      "events",
      { id: "hello", ...document },
      "",
    ),
  );
});
test("formatting preserves surrounding Markdown and returns an editable selection", () => {
  const bold = formatMarkdown("Hello committee", 6, 15, "bold");
  assert.equal(bold.body, "Hello **committee**");
  assert.equal(bold.body.slice(bold.start, bold.end), "committee");
  assert.equal(
    formatMarkdown("", 0, 0, "link").body,
    "[link text](https://example.com)",
  );
  assert.equal(
    formatMarkdown("Hello", 5, 5, "heading").body,
    "Hello\n## Heading",
  );
  for (const kind of ["bold", "italic", "heading", "list", "quote", "link"])
    assert.ok(formatMarkdown("", 0, 0, kind).body.length > 0);
});
test("exact revisions confirm deployment without checks; build success alone does not", () => {
  const check = {
    id: 1,
    name: "Production",
    head_sha: sha,
    status: "completed",
    conclusion: "success",
  };
  assert.equal(
    classifyDeployment(sha, sha, [], "Production").state,
    "deployed",
  );
  assert.equal(
    classifyDeployment(sha, other, [check], "Production").state,
    "built",
  );
  assert.equal(
    classifyDeployment(sha, null, [{ ...check, head_sha: other }], "Production")
      .state,
    "pending",
  );
  assert.equal(
    classifyDeployment(
      sha,
      null,
      [{ ...check, name: "Unrelated" }],
      "Production",
    ).state,
    "pending",
  );
  assert.equal(
    classifyDeployment(
      sha,
      null,
      [{ ...check, conclusion: "failure" }],
      "Production",
    ).state,
    "failed",
  );
  assert.equal(
    classifyDeployment(
      sha,
      null,
      [{ ...check, status: "in_progress" }],
      "Production",
    ).state,
    "pending",
  );
  assert.equal(
    classifyDeployment(
      sha,
      null,
      [{ ...check, conclusion: "skipped" }],
      "Production",
    ).state,
    "unverified",
  );
  assert.equal(
    classifyDeployment(
      sha,
      null,
      [
        { ...check, conclusion: "failure" },
        { ...check, id: 2, status: "queued" },
      ],
      "Production",
    ).state,
    "pending",
  );
});
test("deployment API uses current bound assets and safely validates commit identifiers", async () => {
  const github = provider(() => {
    throw Error("must not fetch GitHub when exact revision is already live");
  });
  const bindings = {
    ASSETS: { fetch: async () => Response.json({ commit: sha }) },
  };
  const response = await contentApi(
    new Request(`https://example.com/api/admin/content/deployment?sha=${sha}`),
    bindings,
    github,
  );
  assert.equal((await response.json()).state, "deployed");
  assert.equal(
    (
      await contentApi(
        new Request(
          "https://example.com/api/admin/content/deployment?sha=../main",
        ),
        bindings,
        github,
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await contentApi(
        new Request("https://example.com/api/admin/content/summary", {
          method: "POST",
        }),
        bindings,
        github,
      )
    ).status,
    405,
  );
  const unknown = await github.deployment(other, null);
  assert.equal(unknown.state, "unverified");
});
test("configured deployment check is read-only and queried for the actual commit", async () => {
  let requested = "";
  const github = provider(
    async (url) => {
      requested = url;
      return Response.json({
        check_runs: [
          {
            id: 1,
            name: "Cloudflare Production",
            head_sha: sha,
            status: "in_progress",
          },
        ],
      });
    },
    { GITHUB_DEPLOYMENT_CHECK: "Cloudflare Production" },
  );
  github.createToken = async () => "checks-token";
  assert.equal((await github.deployment(sha, null)).state, "pending");
  assert.ok(requested.includes(`/commits/${sha}/check-runs`));
  assert.ok(requested.includes("Cloudflare%20Production"));
});
test("transient reads retry once; mutation timeouts are not retried or hidden", async () => {
  let calls = 0;
  const github = provider(async () => {
    calls++;
    if (calls === 1) throw Error("network");
    return Response.json({ ok: true });
  });
  assert.deepEqual(await github.request("/test"), { ok: true });
  assert.equal(calls, 2);
  calls = 0;
  github.transport = async () => {
    calls++;
    throw Error("network");
  };
  await assert.rejects(
    () => github.remove("events", "hello", sha),
    (error) => error.status === 502 && error.code === "uncertain_write",
  );
  assert.equal(calls, 1);
  calls = 0;
  await assert.rejects(
    () => github.request("/test"),
    (error) => error.status === 502,
  );
  assert.equal(calls, 2);
});
test("rate limit response exposes a bounded retry hint without upstream details", async () => {
  const github = provider(
    async () =>
      new Response("", { status: 429, headers: { "Retry-After": "90" } }),
  );
  const response = await contentApi(
    new Request("https://example.com/api/admin/content/events"),
    {},
    github,
  );
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("Retry-After"), "90");
  assert.equal((await response.json()).code, "rate_limit");
});
test("one malformed document does not break a listing; genuine backend failures remain visible", async () => {
  const github = provider(async () =>
    Response.json([
      { type: "file", name: "good.md" },
      { type: "file", name: "broken.md" },
      { type: "file", name: "Bad Name.md" },
    ]),
  );
  github.read = async (c, id) => {
    if (id === "broken")
      throw new ContentError(502, "Unsupported document", "invalid_document");
    return { id, sha, ...document };
  };
  const result = await github.list("events");
  assert.equal(result.items.length, 1);
  assert.equal(result.warnings.length, 2);
  const response = await contentApi(
    new Request("https://example.com/api/admin/content/events"),
    {},
    github,
  );
  const json = await response.json();
  assert.equal(json.items[0].id, "good");
  assert.equal(json.warnings.length, 2);
  github.read = async () => {
    throw new ContentError(429, "Rate limit");
  };
  await assert.rejects(
    () => github.list("events"),
    (e) => e.status === 429,
  );
});
test("summary reports partial counts without hiding a failed collection", async () => {
  const stub = {
    async list(collection) {
      if (collection === "fundraising") throw Error("unavailable");
      return { items: [{ ...document }], warnings: ["Skipped file"] };
    },
    async recent() {
      return [
        {
          sha,
          message: "cms: create events/hello",
          date: "2026-11-12T00:00:00Z",
        },
      ];
    },
  };
  const response = await contentApi(
    new Request("https://example.com/api/admin/content/summary"),
    {},
    stub,
  );
  const json = await response.json();
  assert.equal(json.collections[0].drafts, 1);
  assert.equal(json.collections[0].total, 1);
  assert.ok(json.collections[1].error);
  assert.equal(json.recent[0].sha, sha);
});
test("save/delete return commit SHA separately from the blob SHA", async () => {
  const github = provider(async () =>
    Response.json({ content: { sha }, commit: { sha: other } }),
  );
  const item = await github.save("events", "hello", document, sha);
  assert.equal(item.sha, sha);
  assert.equal(item.commitSha, other);
  assert.equal((await github.remove("events", "hello", sha)).commitSha, other);
});
test("default native fetch is called without binding the provider as this", async () => {
  const native = globalThis.fetch;
  let github;
  try {
    globalThis.fetch = function () {
      assert.notEqual(this, github);
      return Promise.resolve(Response.json({ ok: true }));
    };
    github = new GitHubContentProvider(env);
    github.accessToken = "test";
    github.expires = Date.now() + 3600000;
    assert.equal((await github.request("/test")).ok, true);
  } finally {
    globalThis.fetch = native;
  }
});
test("optional Checks authentication cannot change the content token permissions", async () => {
  const { generateKeyPair, exportPKCS8 } = await import("jose");
  const { privateKey } = await generateKeyPair("RS256", { extractable: true });
  const permissions = [];
  const github = new GitHubContentProvider(
    {
      ...env,
      GITHUB_APP_ID: "123",
      GITHUB_INSTALLATION_ID: "456",
      GITHUB_PRIVATE_KEY: await exportPKCS8(privateKey),
      GITHUB_DEPLOYMENT_CHECK: "Production",
    },
    async (url, options) => {
      const body = JSON.parse(options.body);
      permissions.push(body.permissions);
      if (body.permissions.checks) return new Response("", { status: 403 });
      return Response.json({
        token: "contents-token",
        expires_at: new Date(Date.now() + 3600000).toISOString(),
      });
    },
  );
  const tokens = await Promise.all([
    github.token(),
    github.token(),
    github.token(),
  ]);
  assert.deepEqual(tokens, [
    "contents-token",
    "contents-token",
    "contents-token",
  ]);
  assert.equal(permissions.length, 1);
  await assert.rejects(() => github.createToken(true));
  assert.equal(await github.token(), "contents-token");
  assert.deepEqual(permissions, [{ contents: "write" }, { checks: "read" }]);
});
test("listing reuses parsed documents only when fresh directory SHAs match", async () => {
  let directorySha = sha,
    reads = 0;
  const text =
    "---\ntitle: Event\ndescription: Join us\npublished: 2026-11-12\ndate: 2027-01-01\ndraft: true\n---\n\nHello";
  const github = provider(async (url) => {
    if (url.includes("/events?"))
      return Response.json([
        { type: "file", name: "hello.md", sha: directorySha },
      ]);
    reads++;
    return Response.json({
      type: "file",
      encoding: "base64",
      size: text.length,
      content: btoa(text),
      sha: directorySha,
    });
  });
  await github.list("events");
  await github.list("events");
  assert.equal(reads, 1);
  directorySha = other;
  await github.list("events");
  assert.equal(reads, 2);
  await github.read("events", "hello");
  assert.equal(reads, 3, "Explicit conflict reload always checks GitHub");
});
