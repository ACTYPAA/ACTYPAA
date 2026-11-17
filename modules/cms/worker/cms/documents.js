import { parseDocument, stringify } from "yaml";
import { createContentModel } from "../../lib/content.js";
export function parseContent(collection, text, config) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)([\s\S]*)$/.exec(text);
  if (!match) throw new Error("Invalid frontmatter");
  const doc = parseDocument(match[1], { uniqueKeys: true });
  if (doc.errors.length) throw new Error("Invalid frontmatter");
  return createContentModel(config)
    .documentSchema(collection)
    .parse({
      metadata: doc.toJS({ maxAliasCount: 0 }),
      body: match[2].replace(/^\r?\n/, ""),
    });
}
export function serializeContent(collection, document, config) {
  const value = createContentModel(config)
    .documentSchema(collection)
    .parse(document);
  return `---\n${stringify(value.metadata)}---\n\n${value.body}`;
}
