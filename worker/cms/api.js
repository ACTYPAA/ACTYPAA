import { z } from "zod";
import {
  collections,
  slugSchema,
  documentSchema,
} from "../../src/lib/content.js";
import { GitHubContentProvider, ContentError } from "./github.js";
const json = (value, status = 200) =>
  Response.json(value, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
export async function boundedJson(request) {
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
    if (size > 120000) {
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
/** @param {Request} request @param {any} env @param {import('./github.js').ContentProvider} provider */
export async function contentApi(
  request,
  env,
  provider = new GitHubContentProvider(env),
) {
  try {
    const url = new URL(request.url);
    const parts = url.pathname.replace(/\/$/, "").split("/").slice(4);
    const [collection, id] = parts;
    if (
      parts.length > 2 ||
      !collections.includes(collection) ||
      (id !== undefined && !slugSchema.safeParse(id).success)
    )
      return json({ error: "Content not found." }, 404);
    if (
      !["GET", "POST", "PUT", "DELETE"].includes(request.method) ||
      (request.method === "POST" && id) ||
      (["PUT", "DELETE"].includes(request.method) && !id)
    )
      return json({ error: "Method not allowed." }, 405);
    if (
      request.method !== "GET" &&
      request.headers.get("Origin") !== url.origin
    )
      return json({ error: "Submit changes from this website." }, 403);
    if (request.method === "GET")
      return json(
        id
          ? { item: await provider.read(collection, id) }
          : { items: await provider.list(collection) },
      );
    const input = await boundedJson(request);
    const sha = z.string().regex(/^[a-f0-9]{40}$/);
    if (request.method === "DELETE") {
      const value = z.object({ sha }).strict().parse(input);
      await provider.remove(collection, id, value.sha);
      return json({ ok: true });
    }
    const schema = documentSchema(collection).extend(
      request.method === "POST" ? { id: slugSchema } : { sha },
    );
    const value = schema.parse(input);
    const item = await provider.save(
      collection,
      id || value.id,
      { metadata: value.metadata, body: value.body },
      value.sha,
    );
    return json({ item }, request.method === "POST" ? 201 : 200);
  } catch (error) {
    if (error instanceof z.ZodError)
      return json(
        {
          error:
            "Check the form fields, dates, links and Markdown. Raw HTML is not supported.",
          fields: error.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
        },
        400,
      );
    if (error instanceof ContentError)
      return json({ error: error.message }, error.status);
    return json(
      { error: "Content could not be processed. Try again later." },
      500,
    );
  }
}
