// Pure helpers shared with tests. Storage is supplied by the browser, never used by the Worker.
export function formatMarkdown(body, start, end, format) {
  const selected = body.slice(start, end);
  const formats = {
    bold: ["**", "**", "bold text"],
    italic: ["*", "*", "italic text"],
    link: ["[", "](https://example.com)", "link text"],
    heading: ["## ", "", "Heading"],
    list: ["- ", "", "List item"],
    quote: ["> ", "", "Quote"],
  };
  const [before, after, placeholder] = formats[format];
  const prefix =
    ["heading", "list", "quote"].includes(format) &&
    start > 0 &&
    body[start - 1] !== "\n"
      ? "\n"
      : "";
  const text = selected || placeholder;
  return {
    body:
      body.slice(0, start) + prefix + before + text + after + body.slice(end),
    start: start + prefix.length + before.length,
    end: start + prefix.length + before.length + text.length,
  };
}
export const recoveryKey = (collection, prefix = "cms:recovery:v1:") =>
  `${prefix}${collection}`;
export function readRecovery(storage, collection, prefix = "cms:recovery:v1:") {
  try {
    const value = JSON.parse(
      storage.getItem(recoveryKey(collection, prefix)) || "null",
    );
    if (
      value?.version !== 1 ||
      !value.post ||
      typeof value.post.id !== "string" ||
      typeof value.post.body !== "string" ||
      value.post.body.length > 100000 ||
      !value.post.metadata ||
      typeof value.post.metadata.title !== "string" ||
      typeof value.post.metadata.description !== "string" ||
      typeof value.post.metadata.published !== "string" ||
      typeof value.post.metadata.draft !== "boolean" ||
      Object.values(value.post.metadata).some(
        (entry) =>
          !["string", "boolean", "number", "undefined"].includes(typeof entry),
      ) ||
      (value.post.sha !== undefined &&
        !/^[a-f0-9]{40}$/.test(value.post.sha)) ||
      typeof value.baseline !== "string" ||
      !Number.isFinite(value.savedAt)
    )
      return null;
    // Backups expire rather than keeping committee writing indefinitely on shared devices.
    if (Date.now() - value.savedAt > 30 * 86400000) {
      storage.removeItem(recoveryKey(collection, prefix));
      return null;
    }
    return value;
  } catch {
    return null;
  }
}
export function writeRecovery(
  storage,
  collection,
  post,
  baseline,
  prefix = "cms:recovery:v1:",
) {
  storage.setItem(
    recoveryKey(collection, prefix),
    JSON.stringify({ version: 1, post, baseline, savedAt: Date.now() }),
  );
}
export function clearRecovery(
  storage,
  collection,
  prefix = "cms:recovery:v1:",
) {
  storage.removeItem(recoveryKey(collection, prefix));
}
export function commitState(state) {
  return (
    {
      deployed: "Live deployment verified",
      pending: "Deployment pending",
      built: "Build succeeded · live verification pending",
      failed: "Deployment failed",
      unverified: "Deployment not verified",
    }[state] || "Checking deployment"
  );
}
