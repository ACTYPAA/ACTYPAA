import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { validateProductionContent } from "./helpers/production-content.mjs";
import { parseContent } from "../worker/cms/documents.js";
const fixture = (name) =>
  readFile(new URL("fixtures/" + name, import.meta.url), "utf8");
test("current production documents satisfy schemas, Markdown safety and programme constraints regardless of editorial values or collection size", async () => {
  await validateProductionContent(
    fileURLToPath(new URL("..", import.meta.url)),
  );
});
test("production validation permits changed contact details, confirmed convention details and absent or emptied content directories", async () => {
  const root = await mkdtemp(join(tmpdir(), "actypaa-content-validation-"));
  try {
    const settings = JSON.parse(await fixture("site.json"));
    settings.general.organisationName = "Changed committee name";
    settings.contact.email = "office@example.test";
    Object.assign(settings.convention, {
      startDate: "2027-11-19",
      startTime: "19:00",
      endDate: "2027-11-21",
      endTime: "12:00",
      venueName: "Confirmed fixture venue",
    });
    const programme = JSON.parse(await fixture("programme.json"));
    programme.demonstration = false;
    await mkdir(join(root, "src/data"), { recursive: true });
    await writeFile(join(root, "src/data/site.json"), JSON.stringify(settings));
    await writeFile(
      join(root, "src/data/programme.json"),
      JSON.stringify(programme),
    );
    assert.deepEqual(
      (await validateProductionContent(root)).settings,
      settings,
    );
    await mkdir(join(root, "src/content/events"), { recursive: true });
    await writeFile(
      join(root, "src/content/events/fixture.md"),
      await fixture("content/events.md"),
    );
    await validateProductionContent(root);
    await rm(join(root, "src/content/events"), { recursive: true });
    await mkdir(join(root, "src/content/fundraising"), { recursive: true });
    await validateProductionContent(root);
    // Invalid source remains a real failure: this is not an editorial-value bypass.
    settings.contact.email = "not-an-email";
    await writeFile(join(root, "src/data/site.json"), JSON.stringify(settings));
    await assert.rejects(() => validateProductionContent(root));
    settings.contact.email = "office@example.test";
    settings.convention.startTime = "20:00";
    await writeFile(join(root, "src/data/site.json"), JSON.stringify(settings));
    await assert.rejects(
      () => validateProductionContent(root),
      /Opening Speaker Meeting/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
test("production privacy policy exists and is published", async () => {
  const markdown = await readFile(
    new URL("../src/content/pages/privacy.md", import.meta.url),
    "utf8",
  );

  const document = parseContent("pages", markdown);

  assert.equal(
    document.metadata.draft,
    false,
    "The privacy policy must be published.",
  );

  assert.equal(document.metadata.title, "Privacy Policy");

  assert.ok(
    document.body.trim().length > 0,
    "The privacy policy must contain content.",
  );
});
