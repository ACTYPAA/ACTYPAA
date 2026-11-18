import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  settingsSchema,
  conventionDate,
  readSettingsRecovery,
  writeSettingsRecovery,
  clearSettingsRecovery,
  SETTINGS_RECOVERY_KEY,
  settingsChanges,
} from "../src/lib/settings.js";
import {
  GitHubSettingsProvider,
  SETTINGS_PATH,
} from "../worker/settings/provider.js";
import { settingsApi } from "../worker/settings/api.js";
import { base64, unbase64 } from "../worker/media/provider.js";
import { GitHubContentProvider, ContentError } from "../worker/cms/github.js";
import { contentApi } from "../worker/cms/api.js";
import worker from "../worker/index.js";
const defaults = JSON.parse(
  await readFile(new URL("fixtures/site.json", import.meta.url), "utf8"),
);
const sha = "a".repeat(40),
  commit = "b".repeat(40);
const clone = () => structuredClone(defaults);
function request(
  method = "GET",
  body,
  origin = "https://example.com",
  path = "/api/admin/settings",
) {
  return new Request("https://example.com" + path, {
    method,
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
}
function store() {
  const map = new Map();
  return {
    getItem: (key) => map.get(key),
    setItem: (key, value) => map.set(key, value),
    removeItem: (key) => map.delete(key),
  };
}
function git(transport) {
  const github = new GitHubContentProvider(
    { GITHUB_OWNER: "owner", GITHUB_REPO: "repo", GITHUB_BRANCH: "master" },
    transport,
  );
  github.accessToken = "test-token";
  github.expires = Date.now() + 3600000;
  return github;
}
const encoded = (settings) => ({
  type: "file",
  encoding: "base64",
  sha,
  size: JSON.stringify(settings).length,
  content: base64(new TextEncoder().encode(JSON.stringify(settings))),
});
test("settings fixture supports blank optional fields and unconfirmed details", () => {
  const value = settingsSchema.parse(defaults);
  assert.equal(value.general.organisationName, "ACTYPAA");
  assert.equal(value.convention.startDate, "");
  assert.equal(value.convention.venueName, "");
  assert.equal(value.contact.email, "");
  assert.equal(conventionDate(value.convention), "Late 2027");
});
test("optional fields and groups default to blank while required information is validated", () => {
  const value = clone();
  delete value.contact;
  delete value.social;
  delete value.footer;
  for (const field of [
    "startDate",
    "startTime",
    "endDate",
    "endTime",
    "dateNote",
    "registrationUrl",
    "venueAddress",
  ])
    delete value.convention[field];
  const result = settingsSchema.parse(value);
  assert.equal(result.contact.email, "");
  assert.equal(result.social.facebook, "");
  assert.equal(result.footer.note, "");
  assert.equal(result.convention.registrationUrl, "");
  assert.equal(conventionDate(result.convention), "Dates to be confirmed");
  delete value.general.title;
  assert.equal(settingsSchema.safeParse(value).success, false);
});
test("settings reject unknown keys and technical/HTML inputs at every nesting level", () => {
  for (const mutate of [
    (s) => (s.repository = "other"),
    (s) => (s.general.theme = "red"),
    (s) => (s.footer.tradition = "Replacement"),
    (s) => (s.homepage.aboutText = "<script>alert(1)</script>"),
    (s) => (s.convention.information = "<iframe>"),
    (s) => (s.general.title = "\u0000Bad"),
  ]) {
    const value = clone();
    mutate(value);
    assert.equal(settingsSchema.safeParse(value).success, false);
  }
  const value = clone();
  value.general.organisationName = "Committee & friends";
  assert.equal(settingsSchema.safeParse(value).success, true);
});
test("settings enforce email, phone, URL protocol and length limits", () => {
  for (const field of [
    "social.facebook",
    "social.instagram",
    "convention.registrationUrl",
  ])
    for (const url of [
      "javascript:alert(1)",
      "data:text/html,hi",
      "ftp://example.com/file",
      "//example.com",
      "https://user:pass@example.com",
      "https://example.com/<script>",
    ]) {
      const value = clone();
      const [group, key] = field.split(".");
      value[group][key] = url;
      assert.equal(settingsSchema.safeParse(value).success, false);
    }
  for (const email of ["invalid", "a@example.com\nBcc:evil@example.com"]) {
    const value = clone();
    value.contact.email = email;
    assert.equal(settingsSchema.safeParse(value).success, false);
  }
  const value = clone();
  value.contact.phone = "+61 (2) 1234-5678";
  value.contact.email = "committee@example.com";
  value.social.instagram = "https://instagram.com/actypaa";
  assert.equal(settingsSchema.safeParse(value).success, true);
  value.contact.phone = "javascript:123";
  assert.equal(settingsSchema.safeParse(value).success, false);
  value.general.title = "a".repeat(151);
  assert.equal(settingsSchema.safeParse(value).success, false);
});
test("convention dates/times are optional but confirmed ranges must be valid", () => {
  const value = clone();
  value.convention.startTime = "19:00";
  assert.equal(settingsSchema.safeParse(value).success, false);
  value.convention.startDate = "2027-02-30";
  assert.equal(settingsSchema.safeParse(value).success, false);
  value.convention.startDate = "2027-11-19";
  value.convention.endDate = "2027-11-18";
  assert.equal(settingsSchema.safeParse(value).success, false);
  value.convention.endDate = "2027-11-19";
  value.convention.endTime = "18:00";
  assert.equal(settingsSchema.safeParse(value).success, false);
  value.convention.endDate = "2027-11-21";
  value.convention.endTime = "12:00";
  assert.equal(settingsSchema.safeParse(value).success, true);
  assert.match(
    conventionDate(value.convention),
    /19 November 2027 at 19:00.*21 November 2027 at 12:00.*Canberra time/,
  );
});
test("settings provider reads only the exact configured JSON and validates existing data", async () => {
  const urls = [];
  const provider = new GitHubSettingsProvider(
    git(async (url) => {
      urls.push(url);
      return Response.json(encoded(defaults));
    }),
  );
  assert.deepEqual((await provider.read()).settings, defaults);
  assert.deepEqual(urls, [
    "https://api.github.com/repos/owner/repo/contents/src/data/site.json?ref=master",
  ]);
  assert.equal(SETTINGS_PATH, "src/data/site.json");
  provider.github.transport = async () =>
    Response.json(encoded({ ...defaults, general: { title: "bad" } }));
  await assert.rejects(
    () => provider.read(),
    (e) => e.status === 502 && /malformed/.test(e.message),
  );
});
test("settings save creates a descriptive commit with optimistic file SHA and commit tracking", async () => {
  let call;
  const provider = new GitHubSettingsProvider(
    git(async (url, options) => {
      call = { url, options };
      return Response.json({
        content: { sha: commit },
        commit: { sha: commit },
      });
    }),
  );
  const value = clone();
  value.footer.note = "Thank you for supporting service.";
  const result = await provider.save(value, sha);
  const body = JSON.parse(call.options.body);
  assert.ok(call.url.endsWith("/contents/src/data/site.json"));
  assert.equal(body.sha, sha);
  assert.equal(body.branch, "master");
  assert.equal(body.message, "cms: publish site settings");
  assert.deepEqual(
    JSON.parse(new TextDecoder().decode(unbase64(body.content))),
    value,
  );
  assert.equal(result.sha, commit);
  assert.equal(result.commitSha, commit);
});
test("API rejects invalid, cross-origin, oversized, unsupported and arbitrary-path requests before writing", async () => {
  let writes = 0;
  const provider = {
    save: async () => {
      writes++;
      return {};
    },
  };
  assert.equal(
    (
      await settingsApi(
        request("PUT", { sha, settings: defaults }, "https://evil.example"),
        {},
        provider,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await settingsApi(
        request("PUT", { sha, settings: { ...defaults, worker: "x" } }),
        {},
        provider,
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await settingsApi(
        request("PUT", {
          sha,
          settings: defaults,
          path: "src/pages/index.astro",
        }),
        {},
        provider,
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await settingsApi(
        request("PUT", {
          sha,
          settings: { ...defaults, other: "a".repeat(25000) },
        }),
        {},
        provider,
      )
    ).status,
    413,
  );
  assert.equal(
    (
      await settingsApi(
        request("POST", { sha, settings: defaults }),
        {},
        provider,
      )
    ).status,
    405,
  );
  assert.equal(
    (
      await settingsApi(
        request("GET", undefined, undefined, "/api/admin/settings/anything"),
        {},
        provider,
      )
    ).status,
    404,
  );
  assert.equal(writes, 0);
});
test("settings API returns field errors and preserves conflicts and rate limits", async () => {
  const invalid = clone();
  invalid.contact.email = "bad";
  const response = await settingsApi(
    request("PUT", { sha, settings: invalid }),
    {},
    {},
  );
  assert.equal(response.status, 400);
  assert.equal((await response.json()).fields[0].path, "contact.email");
  for (const [status, expected] of [
    [409, 409],
    [429, 429],
    [503, 502],
  ]) {
    const github = git(
      async () =>
        new Response("", {
          status,
          headers: status === 429 ? { "Retry-After": "60" } : {},
        }),
    );
    const result = await settingsApi(
      request("PUT", { sha, settings: defaults }),
      {},
      new GitHubSettingsProvider(github),
    );
    assert.equal(result.status, expected);
    if (status === 429) assert.equal(result.headers.get("Retry-After"), "60");
  }
});
test("load/save API responses are no-store and returned commit can use existing ancestry verification", async () => {
  const provider = {
    read: async () => ({ sha, settings: defaults }),
    save: async (settings) => ({ sha: commit, settings, commitSha: commit }),
  };
  const loaded = await settingsApi(request(), {}, provider);
  assert.equal(loaded.status, 200);
  assert.equal(loaded.headers.get("Cache-Control"), "no-store");
  const saved = await settingsApi(
    request("PUT", { sha, settings: defaults }),
    {},
    provider,
  );
  assert.equal((await saved.json()).commitSha, commit);
  const github = git(async () => Response.json({ status: "ahead" }));
  const deployed = await contentApi(
    new Request(
      `https://example.com/api/admin/content/deployment?sha=${commit}`,
    ),
    {
      ASSETS: { fetch: async () => Response.json({ commit: "c".repeat(40) }) },
    },
    github,
  );
  assert.equal((await deployed.json()).state, "deployed");
});
test("settings API never allows local bypass or forged Access identities", async () => {
  for (const host of ["localhost", "example.com"])
    for (const method of ["GET", "PUT", "POST", "DELETE"]) {
      const response = await worker.fetch(
        new Request(`http://${host}/api/admin/settings`, {
          method,
          headers: { "Cf-Access-Jwt-Assertion": "fake" },
        }),
        { LOCAL_ADMIN: "true" },
      );
      assert.ok([401, 403].includes(response.status));
    }
});
test("local settings recovery keeps original SHA/baseline and incomplete edits without a commit", () => {
  const storage = store(),
    settings = clone();
  settings.general.title = "";
  writeSettingsRecovery(storage, { settings, baseline: defaults, sha });
  const recovery = readSettingsRecovery(storage);
  assert.equal(recovery.sha, sha);
  assert.equal(recovery.settings.general.title, "");
  assert.deepEqual(recovery.baseline, defaults);
  clearSettingsRecovery(storage);
  assert.equal(readSettingsRecovery(storage), null);
});
test("corrupt, old, invalid or blocked recovery storage is handled safely", () => {
  const storage = store();
  storage.setItem(SETTINGS_RECOVERY_KEY, "bad");
  assert.equal(readSettingsRecovery(storage), null);
  writeSettingsRecovery(storage, {
    settings: defaults,
    baseline: defaults,
    sha,
  });
  const value = JSON.parse(storage.getItem(SETTINGS_RECOVERY_KEY));
  value.savedAt = 1;
  storage.setItem(SETTINGS_RECOVERY_KEY, JSON.stringify(value));
  assert.equal(
    readSettingsRecovery(storage).savedAt,
    1,
    "Old unsaved settings must not silently expire",
  );
  assert.equal(
    readSettingsRecovery({
      getItem() {
        throw Error("blocked");
      },
    }),
    null,
  );
  assert.throws(() =>
    writeSettingsRecovery(
      {
        setItem() {
          throw Error("quota");
        },
      },
      {},
    ),
  );
});
test("change review groups individual approved fields without exposing source configuration", () => {
  const value = clone();
  value.general.title = "ACTYPAA updates";
  value.social.facebook = "https://facebook.com/actypaa";
  assert.deepEqual(
    settingsChanges(defaults, value).map((change) => change.path),
    ["general.title", "social.facebook"],
  );
  assert.deepEqual(settingsChanges(defaults, defaults), []);
});
test("recent content activity includes and deduplicates site settings commits", async () => {
  const urls = [];
  const github = git(async (url) => {
    urls.push(url);
    return Response.json([
      {
        sha: commit,
        commit: {
          message: "cms: publish site settings",
          committer: { date: "2026-11-15T01:00:00Z" },
        },
      },
    ]);
  });
  const recent = await github.recent();
  assert.equal(recent.length, 1);
  assert.equal(recent[0].sha, commit);
  assert.ok(urls.some((url) => url.includes("path=src%2Fdata%2Fsite.json")));
});
test("malformed JSON, unsupported files and absent settings fail with useful read errors", async () => {
  for (const file of [
    {
      type: "file",
      encoding: "base64",
      sha,
      size: 1,
      content: base64(new TextEncoder().encode("{")),
    },
    { type: "dir", encoding: "base64", sha, size: 0, content: "" },
    { type: "file", encoding: "base64", sha, size: 24001, content: "" },
  ]) {
    const provider = new GitHubSettingsProvider(
      git(async () => Response.json(file)),
    );
    assert.equal((await settingsApi(request(), {}, provider)).status, 502);
  }
  const provider = new GitHubSettingsProvider(
    git(async () => new Response("", { status: 404 })),
  );
  const response = await settingsApi(request(), {}, provider);
  assert.equal(response.status, 404);
  assert.match((await response.json()).error, /complete setup/);
});
test("settings recovery rejects unknown fields, corrupt identities and invalid baselines", () => {
  const storage = store();
  for (const mutate of [
    (v) => (v.settings.general.theme = "unexpected"),
    (v) => (v.sha = "../main"),
    (v) => (v.baseline.general.title = ""),
    (v) => (v.settings.worker = "secret"),
  ]) {
    writeSettingsRecovery(storage, {
      settings: clone(),
      baseline: clone(),
      sha,
    });
    const value = JSON.parse(storage.getItem(SETTINGS_RECOVERY_KEY));
    mutate(value);
    storage.setItem(SETTINGS_RECOVERY_KEY, JSON.stringify(value));
    assert.equal(readSettingsRecovery(storage), null);
  }
});

test("settings provider preserves edited contact, optional fields and confirmed convention information", async () => {
  const value = clone();
  value.contact.email = "office@example.test";
  value.contact.phone = "+61 2 1234 5678";
  value.footer.note = "An updated public message";
  Object.assign(value.convention, {
    startDate: "2027-11-19",
    endDate: "2027-11-21",
    venueName: "A confirmed venue",
    registrationUrl: "https://example.com/register",
  });
  const provider = new GitHubSettingsProvider(
    git(async (url, options) =>
      options.method === "PUT"
        ? Response.json({ content: { sha: commit }, commit: { sha: commit } })
        : Response.json(encoded(value)),
    ),
  );
  const current = await provider.read();
  assert.deepEqual(current.settings, value);
  const saved = await provider.save(current.settings, current.sha);
  assert.deepEqual(saved.settings, value);
  assert.equal(saved.commitSha, commit);
});
