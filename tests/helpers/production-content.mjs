// The only tests that intentionally read mutable content validate contracts, never editorial values.
import { readdir, lstat, readFile } from "node:fs/promises";
import { join } from "node:path";
import { cmsConfig } from "../../src/cms/config.js";
import { settingsSchema } from "../../src/lib/settings.js";
import {
  programmeSchema,
  assertProgrammeDates,
} from "../../src/lib/programme.js";
import { parseContent } from "../../worker/cms/documents.js";
async function text(path, limit) {
  const stat = await lstat(path);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > limit)
    throw Error(`Unsupported content file: ${path}`);
  return readFile(path, "utf8");
}
async function markdownFiles(path) {
  let entries;
  try {
    entries = await readdir(path, { withFileTypes: true });
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
  const files = [];
  for (const entry of entries) {
    const child = join(path, entry.name);
    if (entry.isSymbolicLink())
      throw Error(`Content must not contain symbolic links: ${child}`);
    if (entry.isDirectory()) files.push(...(await markdownFiles(child)));
    else if (entry.name.endsWith(".md")) files.push(child);
  }
  return files;
}
export async function validateProductionContent(root) {
  const settings = settingsSchema.parse(
    JSON.parse(await text(join(root, cmsConfig.settings.path), 24000)),
  );
  const programme = programmeSchema.parse(
    JSON.parse(await text(join(root, "src/data/programme.json"), 500000)),
  );
  assertProgrammeDates(programme, settings.convention);
  for (const [collection, definition] of Object.entries(
    cmsConfig.collections,
  )) {
    for (const path of await markdownFiles(join(root, definition.path)))
      parseContent(collection, await text(path, 120000));
  }
  return { settings, programme };
}
