// Verify a copy with its own install, outside the host checkout and module ancestors.
import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
const source = fileURLToPath(new URL("..", import.meta.url));
const npm = process.env.npm_execpath;
if (!npm) throw Error("Run this check with npm run verify:isolated.");
const folder = await mkdtemp(join(tmpdir(), "cms-package-isolated-"));
const destination = join(folder, "package");
const run = (args) =>
  new Promise((done, reject) => {
    const child = spawn(process.execPath, [npm, ...args], {
      cwd: destination,
      stdio: "inherit",
      env: { ...process.env, NODE_PATH: "", NODE_OPTIONS: "" },
    });
    child.on("error", reject);
    child.on("exit", (code) =>
      code === 0
        ? done()
        : reject(Error(`Isolated npm ${args.join(" ")} failed (${code}).`)),
    );
  });
try {
  await cp(source, destination, {
    recursive: true,
    filter: (path) =>
      !relative(source, path)
        .split(/[\\/]/)
        .some((part) => ["node_modules", ".git"].includes(part)),
  });
  // The only project metadata in this fresh directory comes from the CMS package.
  const manifest = JSON.parse(
    await readFile(join(destination, "package.json"), "utf8"),
  );
  const expected = JSON.parse(
    await readFile(join(source, "package.json"), "utf8"),
  );
  if (manifest.name !== expected.name)
    throw Error("Unexpected isolated package.");
  await run(["ci", "--no-audit", "--no-fund"]);
  await run(["run", "verify"]);
  console.log(
    "Isolated CMS npm ci, tests and type checking passed without host source or dependencies.",
  );
} finally {
  await rm(folder, { recursive: true, force: true });
}
