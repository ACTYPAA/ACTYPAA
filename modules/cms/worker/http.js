import { ContentError } from "./cms/github.js";
export async function boundedJson(request, limit = 120000) {
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json")
    throw new ContentError(400, "Expected JSON.");
  const reader = request.body?.getReader();
  if (!reader) throw new ContentError(400, "Missing request body.");
  let size = 0;
  const chunks = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw new ContentError(413, "Document is too large.");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new ContentError(400, "Invalid JSON.");
  }
}
