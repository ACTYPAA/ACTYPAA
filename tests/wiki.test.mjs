import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { buildWiki, syncOutput } from "../scripts/sync-wiki.mjs";

async function fixture(t, files = {}) {
  const root = await fs.mkdtemp(
    path.join(await fs.realpath(os.tmpdir()), "wiki-test-"),
  );
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const sourceRoot = path.join(root, "source");
  const outputRoot = path.join(root, "output");
  const data = {
    "README.md": "# Project\n",
    "docs/index.md":
      "# Welcome\n\n[Editor](administration/content.md#editor)\n",
    "docs/administration/content.md": "# Editor\n\n[Home](../index.md)\n",
    "docs/architecture/media.md": "# Media architecture\n",
    "docs/administration/media.md": "# Media editor\n",
    ...files,
  };
  for (const [name, content] of Object.entries(data)) {
    const file = path.join(sourceRoot, name);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, content);
  }
  return {
    sourceRoot,
    outputRoot,
    repository: "ACTYPAA/ACTYPAA",
    branch: "master",
  };
}
const base = "https://github.com/ACTYPAA/ACTYPAA";

test("stable page names, sidebar grouping and anchor link rewriting", async (t) => {
  const f = await fixture(t);
  const { outputs, sourceCount } = await buildWiki(f);
  assert.equal(sourceCount, 4);
  assert.ok(outputs.has("Architecture-Media.md"));
  assert.ok(outputs.has("Administration-Media.md"));
  assert.match(outputs.get("Home.md"), /\/wiki\/Administration-Content#editor/);
  assert.match(outputs.get("_Sidebar.md"), /Committee administration/);
  assert.match(outputs.get("_Sidebar.md"), /\/wiki\/Architecture-Media/);
  assert.match(outputs.get("_Footer.md"), /source repository/);
});

test("converts Markdown links, images, reference definitions and code-formatted labels", async (t) => {
  const f = await fixture(t, {
    "docs/index.md":
      '# Welcome\n\n[`Read me`](../README.md "Title")\n[Editor](administration/content.md#editor)\n![photo](../assets/photo.png)\n\n[ref]: administration/content.md#editor\n[img]: ../assets/photo.png\n\n[Editor][ref]\n![photo][img]\n',
    "assets/photo.png": "fixture",
  });
  const { outputs } = await buildWiki(f);
  const home = outputs.get("Home.md");
  assert.ok(
    home.includes("[`Read me`](" + base + '/blob/master/README.md "Title")'),
  );
  assert.ok(
    home.includes(
      "![photo](https://raw.githubusercontent.com/ACTYPAA/ACTYPAA/master/assets/photo.png)",
    ),
  );
  assert.ok(
    home.includes("[ref]: " + base + "/wiki/Administration-Content#editor"),
  );
  assert.ok(
    home.includes(
      "[img]: https://raw.githubusercontent.com/ACTYPAA/ACTYPAA/master/assets/photo.png",
    ),
  );
});

test("does not rewrite fenced code, inline code, or external links", async (t) => {
  const f = await fixture(t, {
    "docs/index.md":
      "# Home\n\n`[example](not-found.md)`\n\n```md\n[example](not-found.md)\n```\n\n~~~\n[example](bad.md)\n~~~\n\n[Example](https://example.com)\n",
  });
  const { outputs } = await buildWiki(f);
  assert.ok(outputs.get("Home.md").includes("`[example](not-found.md)`"));
  assert.ok(
    outputs.get("Home.md").includes("```md\n[example](not-found.md)\n```"),
  );
  assert.ok(outputs.get("Home.md").includes("[Example](https://example.com)"));
});

test("rejects missing relative targets, missing anchors and traversal", async (t) => {
  const f = await fixture(t);
  for (const link of [
    "bad.md",
    "administration/content.md#bad",
    "../../secret.md",
  ]) {
    await fs.writeFile(
      path.join(f.sourceRoot, "docs/index.md"),
      "# Home\n\n[bad](" + link + ")\n",
    );
    await assert.rejects(
      buildWiki(f),
      /Missing|Unknown heading|escapes repository/,
    );
  }
});

test("missing docs index and page-name collisions fail validation", async (t) => {
  const f = await fixture(t, {
    "docs/administration-content.md": "# Conflict\n",
  });
  await assert.rejects(buildWiki(f), /collision/);
  await fs.unlink(path.join(f.sourceRoot, "docs/index.md"));
  await assert.rejects(buildWiki(f), /Missing required documentation index/);
});

test("rejects symlinks in documentation and repository-link targets", async (t) => {
  const f = await fixture(t);
  await fs.symlink("../README.md", path.join(f.sourceRoot, "docs/symlink.md"));
  await assert.rejects(buildWiki(f), /Symbolic link/);
});

test("first generation and repeat are deterministic; unrelated pages preserved", async (t) => {
  const f = await fixture(t);
  await fs.mkdir(f.outputRoot);
  await fs.writeFile(
    path.join(f.outputRoot, "Manual.md"),
    "# Existing manually maintained page\n",
  );
  const built = await buildWiki(f);
  assert.equal((await syncOutput({ ...f, ...built })).written, 6);
  assert.deepEqual(await syncOutput({ ...f, ...built }), {
    written: 0,
    removed: 0,
    unchanged: 6,
  });
  assert.equal(
    await fs.readFile(path.join(f.outputRoot, "Manual.md"), "utf8"),
    "# Existing manually maintained page\n",
  );
});

test("unmarked collisions fail before writes; explicit adoption enables replacement", async (t) => {
  const f = await fixture(t);
  await fs.mkdir(f.outputRoot);
  await fs.writeFile(
    path.join(f.outputRoot, "Home.md"),
    "# Existing homepage\n",
  );
  const built = await buildWiki(f);
  await assert.rejects(syncOutput({ ...f, ...built }), /Refusing to overwrite/);
  assert.deepEqual(await fs.readdir(f.outputRoot), ["Home.md"]);
  await syncOutput({ ...f, ...built, adoptExisting: true });
  assert.match(
    await fs.readFile(path.join(f.outputRoot, "Home.md"), "utf8"),
    /Generated by scripts/,
  );
});

test("only stale generated pages are deleted", async (t) => {
  const f = await fixture(t);
  await syncOutput({ ...f, ...(await buildWiki(f)) });
  await fs.writeFile(path.join(f.outputRoot, "Manual.md"), "# Preserve me\n");
  await fs.unlink(path.join(f.sourceRoot, "docs/architecture/media.md"));
  const result = await syncOutput({ ...f, ...(await buildWiki(f)) });
  assert.equal(result.removed, 1);
  await assert.rejects(
    fs.stat(path.join(f.outputRoot, "Architecture-Media.md")),
    { code: "ENOENT" },
  );
  assert.ok(await fs.stat(path.join(f.outputRoot, "Manual.md")));
});

test("refuses writing inside source, symlink collisions and case collisions", async (t) => {
  const f = await fixture(t);
  const built = await buildWiki(f);
  await assert.rejects(
    syncOutput({ ...f, ...built, outputRoot: path.join(f.sourceRoot, "docs") }),
    /outside the source/,
  );
  await fs.mkdir(f.outputRoot);
  await fs.symlink(
    path.join(f.sourceRoot, "README.md"),
    path.join(f.outputRoot, "Home.md"),
  );
  await assert.rejects(
    syncOutput({ ...f, ...built, adoptExisting: true }),
    /Refusing to overwrite/,
  );
  await fs.unlink(path.join(f.outputRoot, "Home.md"));
  await fs.writeFile(path.join(f.outputRoot, "home.md"), "# existing\n");
  await assert.rejects(
    syncOutput({ ...f, ...built, adoptExisting: true }),
    /case mismatch/,
  );
});
