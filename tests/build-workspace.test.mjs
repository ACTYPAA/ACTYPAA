import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createBuildWorkspace } from "./helpers/build-workspace.mjs";
test("disposable build fixtures exclude live settings/content and cannot write outside their checkout", async () => {
  const paths = ["../src/data/site.json", "../src/data/programme.json"];
  const before = await Promise.all(
    paths.map((path) => readFile(new URL(path, import.meta.url))),
  );
  const workspace = await createBuildWorkspace();
  try {
    assert.equal(
      await workspace.read("src/data/site.json"),
      await readFile(new URL("fixtures/site.json", import.meta.url), "utf8"),
    );
    assert.equal(
      await workspace.read("src/data/programme.json"),
      await readFile(
        new URL("fixtures/programme.json", import.meta.url),
        "utf8",
      ),
    );
    await workspace.remove("src/content/events");
    await workspace.write("src/data/site.json", "Temporary test-only values");
    await assert.rejects(
      () => workspace.write("../outside.json", "No"),
      /disposable checkout/,
    );
    await assert.rejects(
      () => workspace.write("node_modules/sentinel.json", "No"),
      /read-only/,
    );
  } finally {
    await workspace.dispose();
  }
  const after = await Promise.all(
    paths.map((path) => readFile(new URL(path, import.meta.url))),
  );
  assert.deepEqual(after, before);
});
