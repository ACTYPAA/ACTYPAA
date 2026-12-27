import assert from "node:assert/strict";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import worker, { authorised } from "../worker/index.js";
import { pluginServer } from "../worker/cms/plugin.js";

const origin = "https://cms.example.test";
const resource = new URL("/mcp", origin);
const issuer = "https://team.cloudflareaccess.com";
const seed = {
  title: "Fundraiser",
  description: "A fundraising event.",
  published: "2026-11-16",
};

const collections = ["events", "fundraising", "pages"];

test("MCP accepts Access-authorised operators without an email allowlist and rejects invalid assertions", async (t) => {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk = await exportJWK(publicKey);
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(String(url), issuer + "/cdn-cgi/access/certs");
    return Response.json({ keys: [{ ...jwk, kid: "test-key", alg: "RS256" }] });
  });
  const env = {
    ACCESS_TEAM_DOMAIN: new URL(issuer).hostname,
    ACCESS_AUD: "browser-audience",
    CMS_PLUGIN_ACCESS_AUD: "mcp-audience",
    CMS_PLUGIN_RESOURCE: resource.href,
  };
  const sign = (claims = {}) =>
    new SignJWT({
      iss: issuer,
      aud: [env.CMS_PLUGIN_ACCESS_AUD],
      sub: "operator",
      email: "editor@example.test",
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 60,
      ...claims,
    })
      .setProtectedHeader({ alg: "RS256", kid: "test-key" })
      .sign(privateKey);
  const post = (assertion, url = resource, method = "tools/list", params) =>
    new Request(url, {
      method: "POST",
      headers: {
        Accept: "application/json, text/event-stream",
        "Content-Type": "application/json",
        Authorization: "Bearer oauth:opaque",
        ...(assertion ? { "Cf-Access-Jwt-Assertion": assertion } : {}),
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
  const assertion = await sign();
  const browserAssertion = await sign({
    aud: [env.ACCESS_AUD],
    email: "new-editor@example.test",
  });
  assert.equal(
    await authorised(
      post(browserAssertion, origin + "/api/admin/content/events"),
      env,
      true,
    ),
    true,
  );
  assert.equal(
    await authorised(
      post(assertion, origin + "/api/admin/content/events"),
      env,
      true,
    ),
    false,
  );
  assert.equal(
    await authorised(
      new Request("http://localhost/api/admin/content/events", {
        headers: {
          "Cf-Access-Authenticated-User-Email": "editor@example.test",
        },
      }),
      { ...env, LOCAL_ADMIN: "true" },
      true,
    ),
    false,
  );
  assert.equal((await worker.fetch(post(assertion), {})).status, 404);
  assert.equal(
    (await worker.fetch(post(assertion), { ...env, CMS_PLUGIN_ACCESS_AUD: "" }))
      .status,
    404,
  );
  assert.equal(
    (
      await worker.fetch(post(assertion), {
        ...env,
        CMS_PLUGIN_ACCESS_AUD: env.ACCESS_AUD,
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await worker.fetch(
        post(assertion, "https://preview.example.test/mcp"),
        env,
      )
    ).status,
    404,
  );
  assert.equal((await worker.fetch(post(), env)).status, 401);
  for (const claims of [
    { iss: origin },
    { aud: [env.ACCESS_AUD] },
    { exp: 1 },
    { email: undefined },
    { email: "" },
    { email: "not-an-email" },
    { email: 123 },
    { sub: undefined },
  ])
    assert.equal(
      (await worker.fetch(post(await sign(claims)), env)).status,
      401,
    );
  assert.equal(
    (
      await worker.fetch(
        post(assertion, origin + "/api/admin/content/events"),
        env,
      )
    ).status,
    401,
  );
  const tools = await (await worker.fetch(post(assertion), env)).json();
  assert.equal(tools.result.tools.length, 5);
  // A second operator with a valid assertion needs no Worker configuration.
  const newOperator = await sign({
    email: "new-editor@example.test",
    sub: "new-operator",
  });
  const newOperatorResponse = await worker.fetch(post(newOperator), env);
  assert.equal(newOperatorResponse.status, 200);
  assert.equal((await newOperatorResponse.json()).result.tools.length, 5);
  assert.deepEqual(tools.result.tools[0]._meta.securitySchemes, [
    { type: "oauth2", scopes: [] },
  ]);
  const denial = await (
    await worker.fetch(
      post(assertion, resource, "tools/call", {
        name: "publish_draft",
        arguments: { collection: "events", id: "example", sha: "a".repeat(40) },
      }),
      env,
    )
  ).json();
  assert.equal(denial.result.isError, true);
  assert.match(denial.result.content[0].text, /does not have permission/);
});

test("MCP validates and version-checks drafts and permissions across all collections", async (t) => {
  for (const collection of collections) {
    const rows = new Map();
    let writes = 0;
    const provider = {
      async read(collection, id) {
        return rows.get(`${collection}/${id}`);
      },
      async list(collection) {
        return {
          items: [...rows]
            .filter(([key]) => key.startsWith(`${collection}/`))
            .map(([, value]) => value),
        };
      },
      async save(collection, id, document, sha) {
        const key = `${collection}/${id}`;
        assert.equal(rows.get(key)?.sha, sha);
        const item = {
          id,
          ...document,
          sha: String(++writes).padStart(40, "0"),
          commitSha: "a".repeat(40),
        };
        rows.set(key, item);
        return item;
      },
    };
    async function connect(scopes) {
      const server = pluginServer(
        () => provider,
        origin,
        new Set(scopes),
        () => "Bearer",
      );
      const client = new Client({ name: "local-test", version: "1.0.0" });
      const [clientTransport, serverTransport] =
        InMemoryTransport.createLinkedPair();
      await server.connect(serverTransport);
      await client.connect(clientTransport);
      t.after(async () => {
        await client.close();
        await server.close();
      });
      return async (name, args) => {
        const response = await client.callTool({ name, arguments: args });
        return {
          error: Boolean(response.isError),
          data: JSON.parse(response.content[0].text),
        };
      };
    }
    const editor = await connect(["cms:read", "cms:draft"]);
    const publisher = await connect(["cms:read", "cms:draft", "cms:publish"]);
    for (const collection of ["events", "fundraising", "pages"]) {
      const item = { collection, id: "test-item" };
      const data = {
        ...item,
        body: "Details.",
        metadata: {
          ...seed,
          ...(collection === "events"
            ? { date: "2026-12-12" }
            : collection === "fundraising"
              ? { target: 500 }
              : {}),
        },
      };
      assert.equal(
        (
          await editor("create_draft", {
            ...data,
            body: "<script>unsafe</script>",
          })
        ).error,
        true,
      );
      const created = (await editor("create_draft", data)).data;
      assert.equal(created.metadata.draft, true);
      assert.equal((await editor("get_content", item)).data.sha, created.sha);
      const updated = (
        await editor("update_content", {
          ...data,
          sha: created.sha,
          body: "Reviewed.",
        })
      ).data;
      assert.equal(updated.body, "Reviewed.");
      assert.equal(
        (await editor("publish_draft", { ...item, sha: updated.sha })).error,
        true,
      );
      assert.equal(
        (await publisher("publish_draft", { ...item, sha: created.sha })).error,
        true,
      );
      const published = (
        await publisher("publish_draft", { ...item, sha: updated.sha })
      ).data;
      assert.equal(published.metadata.draft, false);
      assert.equal(published.commitSha, "a".repeat(40));
      assert.equal(
        (await editor("update_content", { ...data, sha: published.sha })).error,
        true,
      );
      assert.equal(
        (await publisher("update_content", { ...data, sha: published.sha }))
          .data.metadata.draft,
        false,
      );
      assert.equal(
        (await editor("list_content", { collection })).data.items.length,
        1,
      );
    }
    assert.equal(writes, collections.length * 4);
  }
});
