// Test-only build checkout: all editable documents and outputs stay outside the real checkout.
import {
  cp,
  mkdtemp,
  mkdir,
  readFile,
  writeFile,
  rm,
  symlink,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative, resolve, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { stripVTControlCharacters } from "node:util";
import { cmsConfig } from "../../src/cms/config.js";
const source = fileURLToPath(new URL("../..", import.meta.url));
export async function createBuildWorkspace() {
  const folder = await mkdtemp(join(tmpdir(), "actypaa-build-fixture-"));
  const root = join(folder, "site");
  const dispose = () => rm(folder, { recursive: true, force: true });
  const location = (path) => {
    const target = resolve(root, path),
      part = relative(root, target);
    if (part.split(/[\\/]/).includes("node_modules"))
      throw Error("Fixture dependency tools are read-only.");
    if (part.startsWith("..") || isAbsolute(part))
      throw Error("Fixture writes must stay inside the disposable checkout.");
    return target;
  };
  const write = async (path, data) => {
    const target = location(path);
    await mkdir(resolve(target, ".."), { recursive: true });
    await writeFile(target, data);
  };
  try {
    await mkdir(root);
    for (const path of [
      "package.json",
      "astro.config.mjs",
      "tsconfig.json",
      "src",
      "modules",
      "public",
    ]) {
      await cp(join(source, path), join(root, path), {
        recursive: true,
        filter: (entry) => {
          const part = relative(source, entry).replaceAll("\\", "/");
          return (
            !part
              .split("/")
              .some((segment) => ["node_modules", ".git"].includes(segment)) &&
            ![
              "src/content",
              cmsConfig.settings.path,
              cmsConfig.media.path,
              "src/data/programme.json",
            ].includes(part)
          );
        },
      });
    }
    // Dependency tools are shared read-only; all Astro/Vite caches and generated files are local.
    await symlink(
      join(source, "node_modules"),
      join(root, "node_modules"),
      "junction",
    );
    for (const name of ["site.json", "programme.json"])
      await write(
        "src/data/" + name,
        await readFile(new URL("../fixtures/" + name, import.meta.url)),
      );
    for (const collection of ["events", "fundraising"]) {
      const text = await readFile(
        new URL("../fixtures/content/" + collection + ".md", import.meta.url),
        "utf8",
      );
      await write(`src/content/${collection}/fixture-published.md`, text);
      await write(
        `src/content/${collection}/fixture-draft.md`,
        text.replace("draft: false", "draft: true"),
      );
    }
    await write(
      "src/content/pages/privacy.md",
      await readFile(
        new URL("../fixtures/content/pages.md", import.meta.url),
        "utf8",
      ),
    );
    await write(
      "public/fixture-artwork.webp",
      await readFile(new URL("../fixtures/media.webp", import.meta.url)),
    );
    await write(
      "astro.fixture.config.mjs",
      `import base from './astro.config.mjs';\nimport {fileURLToPath} from 'node:url';\nexport default {...base,cacheDir:fileURLToPath(new URL('./.test-cache/',import.meta.url)),vite:{...base.vite,cacheDir:fileURLToPath(new URL('./.vite-cache/',import.meta.url))}};\n`,
    );
  } catch (error) {
    await dispose();
    throw error;
  }
  return {
    root,
    write,
    dispose,
    read: (path) => readFile(location(path), "utf8"),
    remove: (path) => rm(location(path), { recursive: true, force: true }),
    build: ({ now } = {}) => {
      try {
        return execFileSync(
          process.execPath,
          [
            ...(now === undefined
              ? []
              : [
                  "--import",
                  "data:text/javascript," +
                    encodeURIComponent(
                      `Date.now = () => ${JSON.stringify(now)};`,
                    ),
                ]),
            join(root, "node_modules/astro/bin/astro.mjs"),
            "build",
            "--config",
            "astro.fixture.config.mjs",
          ],
          {
            cwd: root,
            stdio: "pipe",
            env: { ...process.env, NODE_PATH: "", NODE_OPTIONS: "" },
          },
        ).toString();
      } catch (error) {
        const stdout = stripVTControlCharacters(error.stdout?.toString() || "");
        const stderr = stripVTControlCharacters(error.stderr?.toString() || "");
        throw new Error(`Fixture build failed:\n${stdout}\n${stderr}`, {
          cause: error,
        });
      }
    },
  };
}
export async function createBuiltWorkspace() {
  const workspace = await createBuildWorkspace();
  try {
    workspace.build();
    return workspace;
  } catch (error) {
    await workspace.dispose();
    throw error;
  }
}
