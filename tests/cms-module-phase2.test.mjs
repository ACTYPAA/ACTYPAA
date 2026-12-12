import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parse } from "yaml";
import { cmsConfig } from "../src/cms/config.js";
import { createNavigation } from "../modules/cms/config.js";
test("host subscriber and future programme extensions have unique stable navigation identities", () => {
  assert.deepEqual(
    createNavigation(cmsConfig).map(({ id, label }) => [id, label]),
    [
      ["dashboard", "Dashboard"],
      ["subscribers", "Subscribers"],
      ["events", "Events"],
      ["fundraising", "Fundraising"],
      ["pages", "Pages"],
      ["media-library", "Media Library"],
      ["site-settings", "Site Settings"],
      ["convention-programme", "Convention Programme"],
    ],
  );
});
test("subscriber-only CSS remains host-owned and host CI verifies an isolated package", async () => {
  const subscriber = await readFile(
    new URL("../src/components/admin/subscriber.css", import.meta.url),
    "utf8",
  );
  const component = await readFile(
    new URL("../src/components/admin/SubscriberAdmin.tsx", import.meta.url),
    "utf8",
  );
  assert.match(subscriber, /\.subscriber-count/);
  assert.match(subscriber, /\.subscriber-export-button/);
  assert.match(component, /import "\.\/subscriber.css"/);
  const workflow = parse(
    await readFile(
      new URL("../.github/workflows/ci.yml", import.meta.url),
      "utf8",
    ),
  );
  assert.ok(
    workflow.jobs.cms.steps.some(
      (step) =>
        step.run === "npm run verify:isolated" &&
        step["working-directory"] === "modules/cms",
    ),
  );
  const standalone = parse(
    await readFile(
      new URL("../modules/cms/.github/workflows/ci.yml", import.meta.url),
      "utf8",
    ),
  );
  assert.ok(standalone.jobs.verify.steps.some((step) => step.run === "npm ci"));
});
