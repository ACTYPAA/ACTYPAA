import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  slugify,
  slugSchema,
  documentSchema,
  safeMarkdown,
} from "../src/lib/content.js";
import { parseContent, serializeContent } from "../worker/cms/documents.js";
import { contentApi } from "../worker/cms/api.js";
import { GitHubContentProvider, ContentError } from "../worker/cms/github.js";
import worker from "../worker/index.js";
const document = {
  metadata: {
    title: "Community event",
    description: "Join us",
    published: "2026-11-09",
    date: "2027-01-01",
    draft: true,
  },
  body: "## Hello\n\n[Safe link](https://example.com)",
};
const sha = "a".repeat(40);
function request(method, id = "", data, origin = "https://example.com") {
  return new Request(
    `https://example.com/api/admin/content/events${id ? `/${id}` : ""}`,
    {
      method,
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: data ? JSON.stringify(data) : undefined,
    },
  );
}
test("fixture documents and generated YAML round trip compatibly", async () => {
  for (const collection of ["events", "fundraising", "pages"]) {
    const doc = parseContent(
      collection,
      await readFile(
        new URL(`fixtures/content/${collection}.md`, import.meta.url),
        "utf8",
      ),
    );

    assert.deepEqual(
      parseContent(collection, serializeContent(collection, doc)),
      doc,
    );
  }

  for (const draft of [true, false]) {
    const value = {
      ...document,
      metadata: {
        ...document.metadata,
        draft,
        title: 'A title: "quoted"\nnext',
      },
    };

    assert.deepEqual(
      parseContent("events", serializeContent("events", value)),
      value,
    );
  }
});
test("Pages collection validates metadata and Markdown safely", () => {
  const validPage = {
    metadata: {
      title: "Privacy Policy",
      description: "How ACTYPAA manages personal information.",
      published: "2026-12-11",
      draft: false,
    },
    body: `
ACTYPAA respects your privacy.

## Information we collect

We collect information voluntarily provided by subscribers.
`,
  };

  const schema = documentSchema("pages");

  // Valid content should be accepted.
  assert.equal(schema.safeParse(validPage).success, true);

  // Missing required metadata should be rejected.
  assert.equal(
    schema.safeParse({
      ...validPage,
      metadata: {
        ...validPage.metadata,
        title: "",
      },
    }).success,
    false,
  );

  // Invalid publication dates should be rejected.
  assert.equal(
    schema.safeParse({
      ...validPage,
      metadata: {
        ...validPage.metadata,
        published: "not-a-date",
      },
    }).success,
    false,
  );

  // Unexpected metadata should be rejected.
  assert.equal(
    schema.safeParse({
      ...validPage,
      metadata: {
        ...validPage.metadata,
        unexpectedField: "value",
      },
    }).success,
    false,
  );

  // Unsafe HTML should be rejected.
  assert.equal(
    schema.safeParse({
      ...validPage,
      body: "<script>alert('xss')</script>",
    }).success,
    false,
  );

  // JavaScript URLs should be rejected.
  assert.equal(
    schema.safeParse({
      ...validPage,
      body: "[Click here](javascript:alert(1))",
    }).success,
    false,
  );

  // Ordinary Markdown should remain supported.
  assert.equal(
    schema.safeParse({
      ...validPage,
      body: `
## Contact

Email [ACTYPAA](mailto:info@actypaa.org.au).
`,
    }).success,
    true,
  );
});
test("slug generation and path restrictions", () => {
  assert.equal(slugify(" Héllo / World! "), "hello-world");
  for (const id of ["../README", "a/b", "%2e%2e", "A", "a.md", ""])
    assert.equal(slugSchema.safeParse(id).success, false);
  const provider = new GitHubContentProvider({});
  assert.throws(() => provider.path("other", "valid"));
  assert.throws(() => provider.path("events", "../outside"));
});
test("schema rejects unsafe content, wrong fields, dates and amounts", () => {
  for (const body of [
    "<script>alert(1)</script>",
    "[x](javascript:alert%281%29)",
    "[x][ref]\n\n[ref]: data:text/html,hi",
    "<img src=x onerror=alert(1)>",
  ])
    assert.equal(safeMarkdown(body), false);
  assert.equal(
    documentSchema("events").safeParse({
      ...document,
      metadata: { ...document.metadata, date: "invalid" },
    }).success,
    false,
  );
  assert.equal(
    documentSchema("events").safeParse({
      ...document,
      metadata: { ...document.metadata, endDate: "2020-01-01" },
    }).success,
    false,
  );
  assert.equal(
    documentSchema("events").safeParse({
      ...document,
      metadata: { ...document.metadata, arbitrary: "field" },
    }).success,
    false,
  );
  assert.equal(
    documentSchema("fundraising").safeParse({
      metadata: {
        title: "x",
        description: "y",
        published: "2026-11-09",
        draft: false,
        target: -1,
      },
      body: "",
    }).success,
    false,
  );
});
test("Markdown accepts email links without allowing unsafe URLs", () => {
  assert.equal(
    safeMarkdown("[Email ACTYPAA](mailto:info@actypaa.org.au)"),
    true,
  );

  assert.equal(safeMarkdown("[Website](https://actypaa.org.au/)"), true);

  assert.equal(safeMarkdown("[Unsafe](javascript:alert(1))"), false);

  assert.equal(safeMarkdown("[Unsafe](data:text/html,hello)"), false);
});
test("API create/read/update/delete with provider and conflict handling", async () => {
  const records = new Map();
  const provider = {
    async list() {
      return { items: [...records.values()], warnings: [] };
    },
    async read(c, id) {
      return records.get(id);
    },
    async save(c, id, value, previous) {
      if (records.has(id) && previous !== records.get(id).sha)
        throw new ContentError(409, "Conflict");
      const item = { id, sha, ...value };
      records.set(id, item);
      return item;
    },
    async remove(c, id, previous) {
      if (previous !== records.get(id)?.sha)
        throw new ContentError(409, "Conflict");
      records.delete(id);
    },
  };
  assert.equal(
    (
      await contentApi(
        request("POST", "", { id: "hello", ...document }),
        {},
        provider,
      )
    ).status,
    201,
  );
  assert.equal(
    (
      await contentApi(
        request("POST", "", { id: "hello", ...document }),
        {},
        provider,
      )
    ).status,
    409,
  );
  assert.equal(
    (await (await contentApi(request("GET"), {}, provider)).json()).items
      .length,
    1,
  );
  assert.equal(
    (
      await contentApi(
        request("PUT", "hello", { ...document, sha: "b".repeat(40) }),
        {},
        provider,
      )
    ).status,
    409,
  );
  assert.equal(
    (
      await contentApi(
        request("PUT", "hello", {
          ...document,
          metadata: { ...document.metadata, draft: false },
          sha,
        }),
        {},
        provider,
      )
    ).status,
    200,
  );
  assert.equal(
    (await contentApi(request("DELETE", "hello", { sha }), {}, provider))
      .status,
    200,
  );
  assert.equal(records.size, 0);
});
test("API rejects CSRF, invalid inputs, oversized requests, unsupported paths", async () => {
  const provider = {
    save() {
      throw Error("must not write");
    },
  };
  assert.equal(
    (
      await contentApi(
        request("POST", "", { id: "x", ...document }, "https://evil.example"),
        {},
        provider,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await contentApi(
        request("POST", "", { id: "../x", ...document }),
        {},
        provider,
      )
    ).status,
    400,
  );
  assert.equal(
    (await contentApi(request("PUT", "x", { ...document }), {}, provider))
      .status,
    400,
  );
  assert.equal(
    (
      await contentApi(
        request("POST", "", { id: "x", ...document, body: "a".repeat(120001) }),
        {},
        provider,
      )
    ).status,
    413,
  );
  assert.equal(
    (
      await contentApi(
        new Request("https://example.com/api/admin/content/nope"),
        {},
        provider,
      )
    ).status,
    404,
  );
});
test("CMS never permits local bypass or fake Access JWTs", async () => {
  for (const host of ["localhost", "example.com"])
    for (const method of ["GET", "POST", "PUT", "DELETE"]) {
      const result = await worker.fetch(
        new Request(`http://${host}/api/admin/content/events`, {
          method,
          headers: { "Cf-Access-Jwt-Assertion": "fake" },
        }),
        { LOCAL_ADMIN: "true" },
      );
      assert.ok([401, 403].includes(result.status));
    }
});
test("GitHub provider maps failures and sends scoped mutation paths and SHA", async () => {
  const calls = [];
  const provider = new GitHubContentProvider(
    { GITHUB_OWNER: "owner", GITHUB_REPO: "repo", GITHUB_BRANCH: "main" },
    async (url, options) => {
      calls.push({ url, options });
      return Response.json({ content: { sha } });
    },
  );
  provider.accessToken = "test-token";
  provider.expires = Date.now() + 3600000;
  await provider.save("events", "hello", document, sha);
  const call = calls[0];
  assert.match(call.url, /\/contents\/src\/content\/events\/hello.md$/);
  assert.equal(JSON.parse(call.options.body).sha, sha);
  assert.equal(JSON.parse(call.options.body).branch, "main");
  for (const [status, headers, expected] of [
    [409, {}, 409],
    [422, {}, 409],
    [404, {}, 404],
    [403, { "x-ratelimit-remaining": "0" }, 429],
    [500, {}, 502],
  ]) {
    provider.transport = async () => new Response("", { status, headers });
    await assert.rejects(
      () => provider.remove("events", "hello", sha),
      (e) => e.status === expected,
    );
  }
  const unconfigured = new GitHubContentProvider({});
  await assert.rejects(
    () => unconfigured.list("events"),
    (e) => e.status === 503,
  );
});
test("public routes filter drafts in lists and static paths", async () => {
  for (const path of [
    "events/index.astro",
    "events/[id].astro",
    "fundraising/index.astro",
    "fundraising/[id].astro",
  ])
    assert.match(
      await readFile(`src/pages/${path}`, "utf8"),
      /!\w+\.data\.draft/,
    );
});
test("signed Access tokens enforce signature, issuer, audience, expiry and committee allowlist", async () => {
  const { generateKeyPair, SignJWT } = await import("jose");
  const { verifyAdminToken } = await import("../worker/index.js");
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const other = await generateKeyPair("RS256");
  const env = {
    ACCESS_TEAM_DOMAIN: "team.cloudflareaccess.com",
    ACCESS_AUD: "admin-audience",
    CMS_ADMIN_EMAILS: "committee@example.com",
  };
  async function token(overrides = {}, key = privateKey) {
    return new SignJWT({
      email: "committee@example.com",
      iss: "https://team.cloudflareaccess.com",
      aud: "admin-audience",
      sub: "identity",
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 300,
      ...overrides,
    })
      .setProtectedHeader({ alg: "RS256" })
      .sign(key);
  }
  assert.equal(
    await verifyAdminToken(await token(), publicKey, env, true),
    true,
  );
  assert.equal(
    await verifyAdminToken(
      await token({ email: "outsider@example.com" }),
      publicKey,
      env,
      true,
    ),
    false,
  );
  assert.equal(
    await verifyAdminToken(
      await token(),
      publicKey,
      { ...env, CMS_ADMIN_EMAILS: "" },
      true,
    ),
    false,
  );
  for (const claims of [
    { iss: "https://evil.example" },
    { aud: "other" },
    { exp: 1 },
    { exp: undefined },
  ])
    await assert.rejects(() =>
      token(claims).then((t) => verifyAdminToken(t, publicKey, env, true)),
    );
  await assert.rejects(() =>
    token({}, other.privateKey).then((t) =>
      verifyAdminToken(t, publicKey, env, true),
    ),
  );
});
test("GitHub App signs a short-lived JWT and requests a repository-scoped installation token", async () => {
  const { generateKeyPair, exportPKCS8, jwtVerify } = await import("jose");
  const { publicKey, privateKey } = await generateKeyPair("RS256", {
    extractable: true,
  });
  const calls = [];
  const env = {
    GITHUB_APP_ID: "123",
    GITHUB_INSTALLATION_ID: "456",
    GITHUB_PRIVATE_KEY: await exportPKCS8(privateKey),
    GITHUB_OWNER: "owner",
    GITHUB_REPO: "repo",
    GITHUB_BRANCH: "main",
  };
  const provider = new GitHubContentProvider(env, async (url, options) => {
    calls.push({ url, options });
    const { payload } = await jwtVerify(
      options.headers.Authorization.slice(7),
      publicKey,
      { issuer: "123", algorithms: ["RS256"] },
    );
    assert.ok(payload.exp - payload.iat <= 600);
    assert.deepEqual(JSON.parse(options.body), {
      repositories: ["repo"],
      permissions: { contents: "write" },
    });
    return Response.json({
      token: "installation-token",
      expires_at: new Date(Date.now() + 3600000).toISOString(),
    });
  });
  assert.equal(await provider.token(), "installation-token");
  assert.equal(await provider.token(), "installation-token");
  assert.equal(calls.length, 1);
  assert.equal(
    calls[0].url,
    "https://api.github.com/app/installations/456/access_tokens",
  );
});
