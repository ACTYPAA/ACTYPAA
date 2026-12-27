import { test } from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve, relative } from "node:path";
import { z } from "zod";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { generateKeyPair, SignJWT } from "jose";
import { defineCmsConfig } from "../config.js";
import { createCmsPlatform } from "../worker.js";
import { createContentModel } from "../lib/content.js";
import {
  createSettingsRecovery,
  settingsChanges,
  reconcileSettings,
} from "../lib/settings.js";
import { recoveryKey } from "../lib/editor.js";
import {
  GitHubContentProvider,
  contentProvider,
} from "../worker/cms/github.js";
import { serializeContent } from "../worker/cms/documents.js";
import { GitHubMediaProvider, base64 } from "../worker/media/provider.js";
import { GitHubSettingsProvider } from "../worker/settings/provider.js";
import { pluginServer } from "../worker/cms/plugin.js";
import { verifyAdminToken } from "../security.js";
const metadataSchema = z
  .object({
    title: z.string().min(1),
    description: z.string().min(1),
    published: z.iso.date(),
    draft: z.boolean().default(false),
    topic: z.string().min(1),
  })
  .strict();
const settingsSchema = z
  .object({
    version: z.literal(1),
    identity: z
      .object({ heading: z.string().min(1), note: z.string() })
      .strict(),
  })
  .strict();
const input = () => ({
  version: 1,
  id: "sample-docs",
  name: "Sample Docs",
  icon: "D",
  locale: "en-GB",
  timeZone: "Europe/London",
  recoveryPrefix: "docs:recovery:",
  collections: {
    articles: {
      label: "Articles",
      path: "editorial/articles",
      schema: metadataSchema,
      fields: [{ key: "topic", label: "Topic", required: true }],
    },
  },
  settings: { path: "configuration/public.json", schema: settingsSchema },
  media: { path: "static/artwork", url: "/artwork/" },
  mcp: {
    name: "sample-docs-cms",
    version: "0.1.0",
    metadataDescription: "Articles require a topic.",
  },
});
const config = defineCmsConfig(input());
const env = () => ({
  GITHUB_OWNER: "sample-org",
  GITHUB_REPO: "docs-site",
  GITHUB_BRANCH: "main",
});
const doc = {
  metadata: {
    title: "New article",
    description: "A description",
    published: "2026-11-17",
    draft: true,
    topic: "History",
  },
  body: "## Sample\n\nMarkdown",
};
const sha = "a".repeat(40),
  commit = "b".repeat(40);
function authenticated(provider, transport) {
  provider.accessToken = "test";
  provider.expires = Date.now() + 3600000;
  provider.transport = transport;
  return provider;
}
const file = (data) => ({
  type: "file",
  encoding: "base64",
  size: new TextEncoder().encode(data).length,
  sha,
  content: base64(new TextEncoder().encode(data)),
});
test("host configuration is explicit, validated, immutable and contains no inherited site defaults", () => {
  assert.equal(config.name, "Sample Docs");
  assert.deepEqual(Object.keys(config.collections), ["articles"]);
  assert.equal(Object.isFrozen(config.collections.articles), true);
  for (const mutate of [
    (value) => delete value.collections,
    (value) => (value.collections.articles.path = "../src/pages"),
    (value) => (value.settings.path = "editorial/articles/settings.json"),
    (value) => (value.media.url = "https://example.com/"),
    (value) => (value.collections.articles.schema = {}),
    (value) => (value.adminEmails = ["someone@example.com"]),
  ]) {
    const value = input();
    mutate(value);
    assert.throws(() => defineCmsConfig(value));
  }
  assert.throws(() => createCmsPlatform({ config }));
  assert.throws(() => new GitHubContentProvider(env()));
});
test("injected collection and settings schemas reject unknown collections and unsafe Markdown", () => {
  const model = createContentModel(config);
  assert.equal(model.documentSchema("articles").safeParse(doc).success, true);
  assert.throws(() => model.documentSchema("events"));
  assert.equal(
    model
      .documentSchema("articles")
      .safeParse({ ...doc, metadata: { ...doc.metadata, topic: "" } }).success,
    false,
  );
  assert.equal(
    model
      .documentSchema("articles")
      .safeParse({ ...doc, body: "<script>evil()</script>" }).success,
    false,
  );
  assert.match(serializeContent("articles", doc, config), /topic: History/);
});
test("provider caches, repository requests and write paths remain isolated across hosts", async () => {
  const sameEnv = env(),
    otherConfig = defineCmsConfig({
      ...input(),
      id: "other",
      collections: {
        notes: { ...input().collections.articles, path: "writing/notes" },
      },
    });
  assert.notEqual(
    contentProvider(sameEnv, config),
    contentProvider(sameEnv, otherConfig),
  );
  assert.notEqual(
    contentProvider(sameEnv, config),
    contentProvider({ ...sameEnv, GITHUB_REPO: "other-repo" }, config),
  );
  assert.equal(
    contentProvider(sameEnv, config),
    contentProvider(sameEnv, config),
  );
  const urls = [];
  const provider = authenticated(
    new GitHubContentProvider(sameEnv, config),
    async (url, options) => {
      urls.push({ url, body: options.body });
      return Response.json({ content: { sha }, commit: { sha: commit } });
    },
  );
  assert.equal(
    provider.path("articles", "new-article"),
    "editorial/articles/new-article.md",
  );
  for (const [collection, id] of [
    ["events", "x"],
    ["articles", "../secret"],
    ["__proto__", "x"],
  ])
    assert.throws(() => provider.path(collection, id));
  await provider.save("articles", "new-article", doc);
  assert.match(
    urls[0].url,
    /repos\/sample-org\/docs-site\/contents\/editorial\/articles\/new-article.md$/,
  );
  assert.equal(JSON.parse(urls[0].body).branch, "main");
});
test("settings storage and reconciliation use host schema, path and recovery namespace", async () => {
  const settings = {
    version: 1,
    identity: { heading: "Documentation", note: "First\nSecond" },
  };
  let call;
  const github = authenticated(
    new GitHubContentProvider(env(), config),
    async (url, options) => {
      call = { url, options };
      return options.method === "PUT"
        ? Response.json({ content: { sha }, commit: { sha: commit } })
        : Response.json(file(JSON.stringify(settings)));
    },
  );
  const provider = new GitHubSettingsProvider(github);
  assert.deepEqual((await provider.read()).settings, settings);
  await provider.save(settings, sha);
  assert.match(call.url, /contents\/configuration\/public.json$/);
  assert.equal(JSON.parse(call.options.body).sha, sha);
  await assert.rejects(() =>
    provider.save({ ...settings, convention: {} }, sha),
  );
  const map = new Map(),
    storage = {
      getItem: (key) => map.get(key),
      setItem: (key, value) => map.set(key, value),
    };
  const recovery = createSettingsRecovery(
    settingsSchema,
    config.recoveryPrefix + "settings",
  );
  const local = structuredClone(settings);
  local.identity.note = "Unsaved\ntext";
  recovery.writeSettingsRecovery(storage, {
    baseline: settings,
    settings: local,
    sha,
  });
  assert.equal(recovery.readSettingsRecovery(storage).sha, sha);
  assert.equal(map.has("docs:recovery:settings"), true);
  assert.equal(
    recoveryKey("articles", config.recoveryPrefix),
    "docs:recovery:articles",
  );
  const latest = structuredClone(settings);
  latest.identity.heading = "New heading";
  assert.equal(
    reconcileSettings(settings, local, latest).settings.identity.heading,
    "New heading",
  );
  assert.deepEqual(
    settingsChanges(settings, local).map((item) => item.path),
    ["identity.note"],
  );
});
test("media repository allowlist and reference scanning use only configured collection paths", async () => {
  const name = "poster-12345678-1234-4123-8123-123456789abc.webp";
  const github = authenticated(
    new GitHubContentProvider(env(), config),
    async (url) => {
      if (url.includes("/git/trees/"))
        return Response.json({
          tree: [
            {
              path: "editorial/articles/post.md",
              type: "blob",
              mode: "100644",
              size: 100,
              sha,
            },
            {
              path: "src/content/events/ignored.md",
              type: "blob",
              mode: "100644",
              size: 100,
              sha,
            },
          ],
        });
      return Response.json({
        encoding: "base64",
        size: 100,
        content: base64(
          new TextEncoder().encode(
            `---\ntitle: Example\n---\n![Artwork](/artwork/${name})`,
          ),
        ),
      });
    },
  );
  const media = new GitHubMediaProvider(github);
  media.head = async () => commit;
  const refs = await media.references(name);
  assert.equal(refs.length, 1);
  assert.equal(refs[0].collection, "articles");
  assert.equal(refs[0].path, "articles/post.md");
  assert.equal(
    media.item({ name, sha, size: 10 }, { items: {} }, commit).url,
    "/artwork/" + name,
  );
  await assert.rejects(
    () =>
      media.commit(
        { manifest: { items: {} }, head: commit },
        [{ path: "public/uploads/unsafe.webp" }],
        "bad",
      ),
    (error) => error.status === 400,
  );
});
test("HTTP CMS and MCP tools share one configured content publishing service", async () => {
  const hostEnv = env();
  const platform = createCmsPlatform({
    config,
    authorise: async () => true,
  });
  const provider = platform.services(hostEnv).content,
    calls = [];
  authenticated(provider, async (url, options) => {
    calls.push({ url, body: JSON.parse(options.body) });
    return Response.json({ content: { sha }, commit: { sha: commit } });
  });
  assert.equal(platform.services(hostEnv).content, provider);
  const response = await platform.handle(
    new Request("https://docs.example/api/admin/content/articles", {
      method: "POST",
      headers: {
        Origin: "https://docs.example",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ id: "browser", ...doc }),
    }),
    hostEnv,
  );
  assert.equal(response.status, 201);
  const server = pluginServer(
    () => platform.services(hostEnv).content,
    "https://docs.example",
    new Set(["cms:read", "cms:draft"]),
    config,
  );
  const client = new Client({ name: "test", version: "1.0" }),
    [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(serverTransport);
    await client.connect(clientTransport);
    const listed = await client.listTools();
    assert.deepEqual(listed.tools[0].inputSchema.properties.collection.enum, [
      "articles",
    ]);
    const result = await client.callTool({
      name: "create_draft",
      arguments: {
        collection: "articles",
        id: "mcp",
        metadata: doc.metadata,
        body: doc.body,
      },
    });
    assert.notEqual(result.isError, true);
    assert.equal(calls.length, 2);
    assert.ok(
      calls.every((call) => call.url.includes("/contents/editorial/articles/")),
    );
    const invalid = await client.callTool({
      name: "create_draft",
      arguments: {
        collection: "articles",
        id: "invalid",
        metadata: { ...doc.metadata, topic: "" },
        body: doc.body,
      },
    });
    assert.equal(invalid.isError, true);
    assert.equal(calls.length, 2);
  } finally {
    await client.close();
    await server.close();
  }
});
test("route mounting fails closed and leaves assets and subscriber APIs to the host", async () => {
  const platform = createCmsPlatform({
    config,
    authorise: async () => false,
  });
  const hostEnv = {
    ...env(),
    LOCAL_ADMIN: "true",
    SUBSCRIBERS: {
      get() {
        throw Error("CMS must not use subscribers");
      },
    },
  };
  for (const path of [
    "/api/admin/content/articles",
    "/api/admin/media",
    "/api/admin/settings",
  ])
    assert.equal(
      (await platform.handle(new Request("http://localhost" + path), hostEnv))
        .status,
      403,
    );
  for (const path of [
    "/api/subscribe",
    "/api/admin/subscribers",
    "/api/admin/export",
    "/admin/",
    "/public-page",
  ]) {
    const request = new Request("https://docs.example" + path);
    assert.equal(platform.matches(request), false);
    assert.equal(await platform.handle(request, hostEnv), null);
  }
  assert.equal(
    (await platform.handle(new Request("https://docs.example/mcp"), hostEnv))
      .status,
    404,
  );
});
test("JWT identity and audience policies are provided per host and cannot inherit another host", async () => {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const issuer = "https://docs-team.cloudflareaccess.com",
    policy = {
      ACCESS_TEAM_DOMAIN: "docs-team.cloudflareaccess.com",
      ACCESS_AUD: "docs-browser",
    };
  const token = await new SignJWT({ email: "editor@docs.example" })
    .setProtectedHeader({ alg: "RS256" })
    .setIssuer(issuer)
    .setAudience("docs-browser")
    .setSubject("editor")
    .setIssuedAt()
    .setExpirationTime("2m")
    .sign(privateKey);
  assert.equal(await verifyAdminToken(token, publicKey, policy, true), true);
  const newEditor = await new SignJWT({ email: "new-editor@docs.example" })
    .setProtectedHeader({ alg: "RS256" })
    .setIssuer(issuer)
    .setAudience("docs-browser")
    .setSubject("new-editor")
    .setIssuedAt()
    .setExpirationTime("2m")
    .sign(privateKey);
  assert.equal(
    await verifyAdminToken(newEditor, publicKey, policy, true),
    true,
  );
  await assert.rejects(() =>
    verifyAdminToken(
      token,
      publicKey,
      { ...policy, ACCESS_AUD: "dedicated-mcp" },
      true,
    ),
  );
  await assert.rejects(() =>
    verifyAdminToken(
      token,
      publicKey,
      { ...policy, ACCESS_TEAM_DOMAIN: "other-team.cloudflareaccess.com" },
      true,
    ),
  );
});
test("all module source imports stay within the module or declared packages", async () => {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const manifest = JSON.parse(
    await readFile(resolve(root, "package.json"), "utf8"),
  );
  const declared = new Set([
    ...Object.keys(manifest.dependencies),
    ...Object.keys(manifest.devDependencies),
    ...Object.keys(manifest.peerDependencies),
  ]);
  async function visit(folder) {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      const path = resolve(folder, entry.name);
      if (["tests", "node_modules", ".git"].includes(entry.name)) continue;
      if (entry.isDirectory()) {
        await visit(path);
        continue;
      }
      if (!/\.(?:js|ts|tsx)$/.test(entry.name)) continue;
      const source = await readFile(path, "utf8");
      for (const match of source.matchAll(
        /(?:from\s*|import\s*\(\s*|import\s*)['"]([^'"]+)['"]/g,
      )) {
        if (match[1].startsWith("."))
          assert.equal(
            relative(root, resolve(dirname(path), match[1])).startsWith(".."),
            false,
            `Escaping import in ${path}: ${match[1]}`,
          );
        else if (!match[1].startsWith("node:")) {
          const name = match[1].startsWith("@")
            ? match[1].split("/").slice(0, 2).join("/")
            : match[1].split("/")[0];
          assert.ok(
            declared.has(name),
            `Undeclared package ${name} in ${path}`,
          );
        }
      }
      assert.doesNotMatch(source, /src\/content|src\/data|ACTYPAA|SUBSCRIBERS/);
    }
  }
  await visit(root);
});

test("a deleted final entry lists as empty only when the repository tree confirms an absent directory", async () => {
  const calls = [];
  const provider = authenticated(
    new GitHubContentProvider(env(), config),
    async (url) => {
      calls.push(url);
      return url.includes("/contents/")
        ? new Response("", { status: 404 })
        : Response.json({
            tree: [{ path: "other-content", type: "tree" }],
            truncated: false,
          });
    },
  );
  assert.deepEqual(await provider.list("articles"), {
    items: [],
    warnings: [],
  });
  assert.equal(calls.length, 2);
  assert.match(
    calls[1],
    /repos\/sample-org\/docs-site\/git\/trees\/main\?recursive=1/,
  );
  // Empty directories reported directly by Contents remain valid too.
  provider.transport = async () => Response.json([]);
  assert.deepEqual(await provider.list("articles"), {
    items: [],
    warnings: [],
  });
});
test("missing, inaccessible, truncated and inconsistent repository responses are not hidden as empty collections", async () => {
  const provider = authenticated(
    new GitHubContentProvider(env(), config),
    async () => new Response("", { status: 404 }),
  );
  await assert.rejects(
    () => provider.list("articles"),
    (error) => error.status === 404,
  );
  for (const tree of [
    { truncated: true, tree: [] },
    { tree: null },
    { tree: [{ path: "editorial/articles", type: "tree" }] },
    { tree: [{ path: "editorial", type: "blob" }] },
  ]) {
    provider.transport = async (url) =>
      url.includes("/contents/")
        ? new Response("", { status: 404 })
        : Response.json(tree);
    await assert.rejects(
      () => provider.list("articles"),
      (error) => [404, 503].includes(error.status),
    );
  }
  for (const status of [429, 503]) {
    provider.transport = async (url) =>
      new Response("", { status: url.includes("/contents/") ? 404 : status });
    await assert.rejects(
      () => provider.list("articles"),
      (error) => [429, 502].includes(error.status),
    );
  }
});

test("HTTP collection and dashboard expose a genuinely missing collection as an empty success", async () => {
  const hostEnv = env(),
    platform = createCmsPlatform({
      config,
      authorise: async () => true,
    });
  authenticated(platform.services(hostEnv).content, async (url) => {
    if (url.includes("/contents/")) return new Response("", { status: 404 });
    if (url.includes("/git/trees/"))
      return Response.json({ tree: [], truncated: false });
    return Response.json([]);
  });
  const listing = await platform.handle(
    new Request("https://docs.example/api/admin/content/articles"),
    hostEnv,
  );
  assert.equal(listing.status, 200);
  assert.deepEqual(await listing.json(), { items: [], warnings: [] });
  const summary = await platform.handle(
    new Request("https://docs.example/api/admin/content/summary"),
    hostEnv,
  );
  const data = await summary.json();
  assert.equal(summary.status, 200);
  assert.equal(data.collections[0].total, 0);
  assert.equal(data.collections[0].drafts, 0);
  assert.equal(data.collections[0].error, undefined);
});
