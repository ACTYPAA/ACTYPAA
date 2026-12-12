import { readFile } from "node:fs/promises";
import { relative } from "node:path";
import { fileURLToPath } from "node:url";
import { parse, walkSync } from "ultrahtml";
import { canonicalUrl, isIndexable } from "../data/site-identity.mjs";

/** @param {ReturnType<typeof parse>} document */
export function headMetadata(document) {
  const robots = [];
  const canonicals = [];
  let hasHead = false;
  walkSync(document, (node) => {
    if (node.type !== 1) return;
    const name = node.name.toLowerCase();
    if (name === "head") hasHead = true;
    if (node.parent?.name?.toLowerCase() !== "head") return;
    const attrs = Object.fromEntries(
      Object.entries(node.attributes).map(([key, value]) => [
        key.toLowerCase(),
        value,
      ]),
    );
    if (name === "meta" && attrs.name?.toLowerCase() === "robots")
      robots.push(attrs.content);
    if (
      name === "link" &&
      attrs.rel?.toLowerCase().split(/\s+/).includes("canonical")
    )
      canonicals.push(attrs.href);
  });
  return {
    hasHead,
    canonicals,
    invalidRobots: robots.some((value) => !value?.trim()),
    noindex: robots.some((value) =>
      (value || "")
        .split(/[\s,]+/)
        .some((directive) => /^(noindex|none)$/i.test(directive)),
    ),
  };
}

/** @param {{ dir: URL; pages: { pathname: string }[]; assets: Map<string, URL[]> }} build */
export async function indexableSitemapPages({ dir, pages, assets }) {
  const generated = new Map();
  for (const files of assets.values()) {
    for (const file of files) {
      const path = relative(fileURLToPath(dir), fileURLToPath(file)).replaceAll(
        "\\",
        "/",
      );
      if (!path.endsWith(".html") || path.startsWith("../")) continue;
      const url = canonicalUrl("/" + path).href;
      if (generated.has(url) && generated.get(url).href !== file.href)
        throw new Error(`Sitemap: multiple generated HTML files match ${url}`);
      generated.set(url, file);
    }
  }

  const indexable = new Set();
  for (const { pathname } of pages) {
    const url = canonicalUrl("/" + pathname.replace(/^\/+/, "")).href;
    if (!isIndexable(url) || /\/(?:404|500)\/$/.test(new URL(url).pathname))
      continue;
    const file = generated.get(url);
    if (!file)
      throw new Error(
        `Sitemap: no generated HTML asset was reported for ${url}`,
      );
    let html;
    try {
      html = await readFile(file, "utf8");
    } catch (cause) {
      throw new Error(
        `Sitemap: cannot read generated HTML for ${url} at ${fileURLToPath(file)} (${cause.code ?? cause.message})`,
        { cause },
      );
    }
    const metadata = headMetadata(parse(html));
    if (!metadata.hasHead || metadata.invalidRobots)
      throw new Error(
        `Sitemap: invalid HTML head or robots metadata for ${url} at ${fileURLToPath(file)}`,
      );
    if (metadata.noindex) continue;
    if (metadata.canonicals.length !== 1 || metadata.canonicals[0] !== url)
      throw new Error(
        `Sitemap: expected one canonical URL matching ${url} in ${fileURLToPath(file)}, found ${JSON.stringify(metadata.canonicals)}`,
      );
    indexable.add(url);
  }
  return indexable;
}
