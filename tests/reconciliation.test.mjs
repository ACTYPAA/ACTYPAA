import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  reconcileSettings,
  writeSettingsRecovery,
  readSettingsRecovery,
  settingsSchema,
  conventionDate,
} from "../src/lib/settings.js";
import { sydneyInstant, formatSydneyDate } from "../src/lib/convention.js";
import {
  programmeSchema,
  programmeDays,
  programmeIssues,
  assertProgrammeDates,
} from "../src/lib/programme.js";
import { validateProgramme } from "../worker/settings/programme.js";
const original = JSON.parse(
  await readFile(new URL("../src/data/site.json", import.meta.url)),
);
const programme = programmeSchema.parse(
  JSON.parse(
    await readFile(new URL("../src/data/programme.json", import.meta.url)),
  ),
);
const clone = () => structuredClone(original);
test("recovery on unchanged repository preserves nested optional and multiline edits", () => {
  const local = clone();
  local.homepage.aboutText = "First line\nSecond line";
  local.contact.email = "";
  local.footer.note = "New note";
  const result = reconcileSettings(original, local, original);
  assert.deepEqual(result.settings, local);
  assert.deepEqual(result.unresolved, []);
});
test("remote updates retain newer untouched values and combine nonconflicting local changes", () => {
  const local = clone(),
    remote = clone();
  local.footer.note = "Local";
  remote.general.title = "Newer website";
  const result = reconcileSettings(original, local, remote);
  assert.equal(result.settings.general.title, "Newer website");
  assert.equal(result.settings.footer.note, "Local");
  assert.equal(result.conflicts.length, 0);
  assert.equal(
    reconcileSettings(original, local, remote, {}, []).settings.footer.note,
    original.footer.note,
  );
});
test("same-field changes require explicit choices; neither selection silently overwrites", () => {
  const local = clone(),
    remote = clone();
  local.homepage.aboutText = "Local\nparagraph";
  remote.homepage.aboutText = "Remote\nparagraph";
  let result = reconcileSettings(original, local, remote);
  assert.deepEqual(result.unresolved, ["homepage.aboutText"]);
  assert.equal(result.settings.homepage.aboutText, remote.homepage.aboutText);
  result = reconcileSettings(original, local, remote, {
    "homepage.aboutText": "local",
  });
  assert.equal(result.settings.homepage.aboutText, local.homepage.aboutText);
  assert.equal(result.unresolved.length, 0);
  assert.equal(
    reconcileSettings(original, local, remote, {
      "homepage.aboutText": "repository",
    }).settings.homepage.aboutText,
    remote.homepage.aboutText,
  );
});
test("interrupted successful save is already applied; subsequent recovery uses latest baseline and SHA", () => {
  const local = clone();
  local.footer.note = "Saved before interruption";
  assert.deepEqual(reconcileSettings(original, local, local).settings, local);
  assert.equal(reconcileSettings(original, local, local).conflicts.length, 0);
  const remote = clone();
  remote.general.title = "Remote";
  const merged = reconcileSettings(original, local, remote).settings;
  const data = new Map(),
    storage = {
      getItem: (key) => data.get(key),
      setItem: (key, value) => data.set(key, value),
    };
  writeSettingsRecovery(storage, {
    baseline: remote,
    settings: merged,
    sha: "b".repeat(40),
  });
  const recovered = readSettingsRecovery(storage);
  assert.equal(recovered.sha, "b".repeat(40));
  assert.deepEqual(recovered.baseline, remote);
  const next = structuredClone(remote);
  next.contact.message = "Another session";
  assert.equal(
    reconcileSettings(recovered.baseline, recovered.settings, next).settings
      .contact.message,
    "Another session",
  );
});
test("Sydney date-only and wall times preserve calendar dates across DST", () => {
  assert.equal(
    sydneyInstant("2027-04-04", "02:30").toISOString(),
    "2027-04-03T15:30:00.000Z",
  );
  assert.throws(() => sydneyInstant("2027-10-03", "02:30"));
  for (const date of ["2027-04-04", "2027-10-03"])
    assert.match(
      formatSydneyDate(date),
      new RegExp(date === "2027-04-04" ? "4 April" : "3 October"),
    );
  const value = clone();
  value.convention.startDate = "2027-10-03";
  value.convention.startTime = "02:30";
  assert.equal(settingsSchema.safeParse(value).success, false);
});
test("programme dates derive from sessions and settings supply only overall convention dates", () => {
  assert.equal(Object.hasOwn(programme, "days"), false);
  assert.equal(programmeDays(programme.sessions).length, 3);
  assert.equal(conventionDate(original.convention), "Late 2027");
  assert.deepEqual(programmeIssues(programme, original.convention), []);
  const convention = {
    ...original.convention,
    startDate: "2027-11-19",
    endDate: "2027-11-21",
  };
  assert.deepEqual(programmeIssues(programme, convention), []);
  convention.startDate = "2027-11-20";
  assert.equal(programmeIssues(programme, convention).length, 2);
  assert.throws(
    () =>
      assertProgrammeDates({ ...programme, demonstration: false }, convention),
    /Opening/,
  );
  assert.throws(
    () =>
      validateProgramme(
        { ...programme, demonstration: false },
        convention,
        true,
      ),
    (e) => e.status === 400,
  );
  assert.throws(
    () => validateProgramme(programme, convention, false),
    /Demonstration/,
  );
  assert.doesNotThrow(() => validateProgramme(programme, convention, true));
});

import { GitHubSettingsProvider } from "../worker/settings/provider.js";
import { base64 } from "../worker/media/provider.js";
const sha = "a".repeat(40),
  programmeSha = "b".repeat(40),
  parent = "c".repeat(40);
function snapshot(data, hash) {
  const text = JSON.stringify(data);
  return {
    type: "file",
    encoding: "base64",
    sha: hash,
    size: text.length,
    content: base64(new TextEncoder().encode(text)),
  };
}
function providerFixture({
  race = false,
  official = false,
  programmeChanged = false,
  currentSettings = original,
} = {}) {
  const calls = [];
  const github = {
    env: {
      GITHUB_OWNER: "owner",
      GITHUB_REPO: "repo",
      GITHUB_BRANCH: "master",
    },
    token: async () => {},
    request: async (path, options = {}) => {
      calls.push({ path, ...options });
      if (path.includes("/git/ref/")) return { object: { sha: parent } };
      if (path.includes("/contents/src/data/site.json"))
        return snapshot(currentSettings, sha);
      if (path.includes("/contents/src/data/programme.json"))
        return snapshot(
          { ...programme, demonstration: !official },
          programmeChanged ? "d".repeat(40) : programmeSha,
        );
      if (path.includes("/git/commits/") && !options.method)
        return { tree: { sha: "tree" } };
      if (path.endsWith("/git/blobs")) return { sha: "new-settings" };
      if (path.endsWith("/git/trees"))
        return {
          sha: "tree2",
          tree: [{ path: "src/data/site.json", sha: "new-settings" }],
        };
      if (path.endsWith("/git/commits")) return { sha: "new-commit" };
      if (path.includes("/git/refs/")) {
        if (race) {
          const { ContentError } = await import("../worker/cms/github.js");
          throw new ContentError(409, "Branch changed");
        }
        return {};
      }
      throw Error("Unexpected request " + path);
    },
  };
  return { provider: new GitHubSettingsProvider(github), calls };
}
test("date publication validates snapshot and atomically advances branch without force", async () => {
  const { provider, calls } = providerFixture();
  const value = clone();
  value.convention.startDate = "2028-01-01";
  const result = await provider.save(value, sha, {
    baselineConvention: original.convention,
    programmeSha,
    acknowledgeDemonstration: true,
  });
  assert.equal(result.commitSha, "new-commit");
  assert.equal(result.sha, "new-settings");
  const tree = JSON.parse(
    calls.find((call) => call.path.endsWith("/git/trees")).body,
  );
  assert.equal(tree.tree.length, 1);
  assert.equal(tree.tree[0].path, "src/data/site.json");
  const update = calls.find((call) => call.method === "PATCH");
  assert.equal(JSON.parse(update.body).force, false);
  assert.ok(
    calls.some((call) => call.path.endsWith("programme.json?ref=" + parent)),
  );
});
test("official out-of-range sessions, unacknowledged examples and changed programme prevent publication", async () => {
  const value = clone();
  value.convention.startDate = "2028-01-01";
  for (const [fixture, options] of [
    [{ official: true }, { acknowledgeDemonstration: true }],
    [{}, { acknowledgeDemonstration: false }],
    [{ programmeChanged: true }, { acknowledgeDemonstration: true }],
  ]) {
    const { provider, calls } = providerFixture(fixture);
    await assert.rejects(
      () =>
        provider.save(value, sha, {
          baselineConvention: original.convention,
          programmeSha,
          ...options,
        }),
      (e) => [400, 409].includes(e.status),
    );
    assert.equal(
      calls.some((call) => call.method === "POST" || call.method === "PATCH"),
      false,
    );
  }
});
test("concurrent programme edits cause a conflict instead of overwriting branch", async () => {
  const { provider } = providerFixture({ race: true });
  const value = clone();
  value.convention.startDate = "2028-01-01";
  await assert.rejects(
    () =>
      provider.save(value, sha, {
        baselineConvention: original.convention,
        programmeSha,
        acknowledgeDemonstration: true,
      }),
    (e) => e.status === 409,
  );
});

test("time-only publishing changes retain programme SHA checks and branch concurrency safeguards", async () => {
  const currentSettings = clone();
  Object.assign(currentSettings.convention, {
    startDate: "2027-11-19",
    startTime: "18:00",
    endDate: "2027-11-21",
    endTime: "12:00",
  });
  const value = structuredClone(currentSettings);
  value.convention.startTime = "19:01";
  const blocked = providerFixture({ official: true, currentSettings });
  await assert.rejects(
    () =>
      blocked.provider.save(value, sha, {
        baselineConvention: currentSettings.convention,
        programmeSha,
        acknowledgeDemonstration: true,
      }),
    (error) => error.status === 400 && /Opening/.test(error.message),
  );
  assert.equal(
    blocked.calls.some(
      (call) => call.method === "POST" || call.method === "PATCH",
    ),
    false,
  );
  for (const fixture of [{ programmeChanged: true }, { race: true }]) {
    const { provider } = providerFixture({ ...fixture, currentSettings });
    await assert.rejects(
      () =>
        provider.save(value, sha, {
          baselineConvention: currentSettings.convention,
          programmeSha,
          acknowledgeDemonstration: true,
        }),
      (error) => error.status === 409,
    );
  }
  const allowed = providerFixture({ official: true, currentSettings });
  value.convention.startTime = "19:00";
  const result = await allowed.provider.save(value, sha, {
    baselineConvention: currentSettings.convention,
    programmeSha,
  });
  assert.equal(result.commitSha, "new-commit");
});
