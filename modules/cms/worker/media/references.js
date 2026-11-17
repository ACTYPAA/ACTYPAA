import { fromMarkdown } from "mdast-util-from-markdown";
// Conservative scanning includes drafts, malformed frontmatter, Markdown definitions and absolute URLs.
export function referencesMedia(text, name) {
  let value = text
    .replace(/\\u([0-9a-f]{4})/gi, (_, n) =>
      String.fromCharCode(parseInt(n, 16)),
    )
    .replace(/\\x([0-9a-f]{2})/gi, (_, n) =>
      String.fromCharCode(parseInt(n, 16)),
    )
    .replace(/&#(?:x([0-9a-f]+)|(\d+));/gi, (_, hex, dec) =>
      String.fromCodePoint(
        Math.min(0x10ffff, parseInt(hex || dec, hex ? 16 : 10)),
      ),
    );
  for (let i = 0; i < 3; i++) {
    try {
      const next = value.replace(/(?:%[0-9a-f]{2})+/gi, (encoded) => {
        try {
          return decodeURIComponent(encoded);
        } catch {
          return encoded;
        }
      });
      if (next === value) break;
      value = next;
    } catch {
      break;
    }
  }
  value = value.replace(/\\([!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~])/g, "$1");
  if (value.includes(name)) return true;
  // CommonMark also resolves escaped characters and HTML entities in URL definitions.
  let found = false;
  const walk = (node) => {
    if (node.url && referencesUrl(node.url, name)) found = true;
    node.children?.forEach(walk);
  };
  walk(fromMarkdown(text));
  return found;
}

// Before publishing, reject known local media URLs that have since been deleted.
export function uploadedNames(document, origin, prefix) {
  const result = new Set();
  const check = (url) => {
    try {
      const parsed = new URL(url, origin);
      if (parsed.origin === origin && parsed.pathname.startsWith(prefix)) {
        const name = decodeURIComponent(parsed.pathname.slice(prefix.length));
        if (/^[a-z0-9]+(?:-[a-z0-9]+)*\.webp$/.test(name)) result.add(name);
      }
    } catch {}
  };
  check(document.metadata.image || "");
  const walk = (node) => {
    if (node.url) check(node.url);
    node.children?.forEach(walk);
  };
  walk(fromMarkdown(document.body));
  return [...result];
}

function referencesUrl(url, name) {
  let value = url;
  for (let i = 0; i < 3; i++) {
    try {
      const next = decodeURIComponent(value);
      if (next === value) break;
      value = next;
    } catch {
      break;
    }
  }
  return value.includes(name);
}
