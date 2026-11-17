// Fail if direct packages resolve from a host/ancestor install instead of this package.
import { readFile, realpath } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("..", import.meta.url));
const manifest = JSON.parse(
  await readFile(new URL("../package.json", import.meta.url), "utf8"),
);
const local = await realpath(resolve(root, "node_modules")).catch(() => {
  throw Error("Run npm ci in the CMS package directory before verification.");
});
if (local !== resolve(await realpath(root), "node_modules"))
  throw Error(
    "CMS node_modules must be local, not linked to a host install. Run npm ci in the CMS package directory.",
  );
for (const name of new Set([
  ...Object.keys(manifest.dependencies),
  ...Object.keys(manifest.devDependencies),
  ...Object.keys(manifest.peerDependencies),
])) {
  const entry = await realpath(resolve(local, name, "package.json"));
  const path = relative(local, entry);
  if (path.startsWith("..") || isAbsolute(path))
    throw Error(
      `${name} resolves outside this package. Run npm ci in the CMS package directory.`,
    );
}
console.log(
  "All direct runtime, development and peer dependencies are installed in this package.",
);
