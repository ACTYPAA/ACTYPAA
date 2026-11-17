import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parse } from "yaml";
const manifest = JSON.parse(
  await readFile(new URL("../package.json", import.meta.url), "utf8"),
);
const lock = JSON.parse(
  await readFile(new URL("../package-lock.json", import.meta.url), "utf8"),
);
test("independent lockfile records all direct dependencies and peers without host/package links", () => {
  assert.equal(lock.name, manifest.name);
  for (const group of ["dependencies", "devDependencies", "peerDependencies"]) {
    assert.deepEqual(lock.packages[""][group], manifest[group]);
    for (const name of Object.keys(manifest[group]))
      assert.ok(lock.packages["node_modules/" + name], `Missing local ${name}`);
  }
  for (const [path, entry] of Object.entries(lock.packages)) {
    assert.ok(path === "" || path.startsWith("node_modules/"));
    assert.notEqual(entry.link, true);
    assert.doesNotMatch(entry.resolved || "", /^(?:file:|link:|\.\.)/);
  }
  assert.equal(manifest.peerDependencies.react, manifest.devDependencies.react);
  assert.equal(
    manifest.peerDependencies["react-dom"],
    manifest.devDependencies["react-dom"],
  );
  for (const name of ["astro", "@astrojs/react"])
    assert.equal(Object.hasOwn(lock.packages, "node_modules/" + name), false);
});
test("portable CI installs and verifies from the package root without host-specific paths", async () => {
  const source = await readFile(
    new URL("../.github/workflows/ci.yml", import.meta.url),
    "utf8",
  );
  const workflow = parse(source),
    steps = workflow.jobs.verify.steps;
  assert.ok(steps.some((step) => step.run === "npm ci"));
  assert.ok(steps.some((step) => step.run === "npm run verify"));
  assert.ok(steps.some((step) => step.run === "npm run verify:isolated"));
  assert.equal(workflow.permissions.contents, "read");
  assert.doesNotMatch(source, /modules\/cms|ACTYPAA|master|GITHUB_PRIVATE_KEY/);
  const isolated = await readFile(
    new URL("../scripts/verify-isolated.mjs", import.meta.url),
    "utf8",
  );
  assert.match(isolated, /mkdtemp/);
  assert.match(isolated, /NODE_PATH: ""/);
});

import {
  mkdtemp,
  mkdir,
  copyFile,
  writeFile,
  symlink,
  rm,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
test("dependency verification rejects missing local installs and host-linked node_modules", async () => {
  const folder = await mkdtemp(join(tmpdir(), "cms-dependency-check-"));
  try {
    const packageRoot = join(folder, "package");
    await mkdir(join(packageRoot, "scripts"), { recursive: true });
    await copyFile(
      new URL("../scripts/check-dependencies.mjs", import.meta.url),
      join(packageRoot, "scripts/check-dependencies.mjs"),
    );
    await writeFile(
      join(packageRoot, "package.json"),
      JSON.stringify({
        type: "module",
        dependencies: { fixture: "1.0.0" },
        devDependencies: {},
        peerDependencies: {},
      }),
    );
    await mkdir(join(folder, "node_modules", "fixture"), { recursive: true });
    await writeFile(
      join(folder, "node_modules", "fixture", "package.json"),
      JSON.stringify({ name: "fixture", version: "1.0.0" }),
    );
    const run = () =>
      spawnSync(
        process.execPath,
        [join(packageRoot, "scripts/check-dependencies.mjs")],
        { encoding: "utf8" },
      );
    let result = run();
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Run npm ci/);
    await symlink(
      join(folder, "node_modules"),
      join(packageRoot, "node_modules"),
      "junction",
    );
    result = run();
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /not linked to a host install/);
    await rm(join(packageRoot, "node_modules"));
    await mkdir(join(packageRoot, "node_modules", "fixture"), {
      recursive: true,
    });
    await copyFile(
      join(folder, "node_modules", "fixture", "package.json"),
      join(packageRoot, "node_modules", "fixture", "package.json"),
    );
    result = run();
    assert.equal(result.status, 0, result.stderr);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
