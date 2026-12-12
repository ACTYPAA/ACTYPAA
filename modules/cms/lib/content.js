import { z } from "zod";
import { fromMarkdown } from "mdast-util-from-markdown";
export const slugSchema = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const slugify = (text) =>
  text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 100)
    .replace(/-$/, "");
export function safeUrl(value) {
  return (
    !/[\x00-\x20\\]/.test(value) &&
    (/^https?:\/\//i.test(value) ||
      /^\/(?!\/)/.test(value) ||
      /^#[\w-]+$/.test(value))
  );
}

export function safeMarkdownUrl(value) {
  return (
    safeUrl(value) ||
    (!/[\x00-\x20\\]/.test(value) &&
      /^mailto:[^\s@/?#]+@[^\s@/?#]+$/i.test(value))
  );
}

export function safeMarkdown(body) {
  let safe = true;

  function walk(node) {
    if (node.type === "html" || (node.url && !safeMarkdownUrl(node.url))) {
      safe = false;
    }

    node.children?.forEach(walk);
  }

  walk(fromMarkdown(body));

  return safe;
}
export function createContentModel(config) {
  const collections = Object.keys(config.collections);
  const documentSchema = (collection) => {
    if (!Object.hasOwn(config.collections, collection))
      throw Error("Unknown content collection");
    return z
      .object({
        metadata: config.collections[collection].schema,
        body: z
          .string()
          .max(100000)
          .refine(safeMarkdown, "Raw HTML and unsafe links are not supported"),
      })
      .strict();
  };
  return { collections, documentSchema };
}
