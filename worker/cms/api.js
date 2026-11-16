import { z } from "zod";
import {
  collections,
  slugSchema,
  documentSchema,
} from "../../src/lib/content.js";
import { contentProvider, ContentError } from "./github.js";
import { uploadedNames } from "../media/references.js";
import { GitHubMediaProvider } from "../media/provider.js";
export async function saveContent(provider, origin, collection, id, document, sha) {
  const value = documentSchema(collection).parse(document);
  const localImages = uploadedNames(value, origin);
  if (localImages.length) {
    const { items } = await new GitHubMediaProvider(provider).list();
    if (localImages.some((name) => !items.some((item) => item.name === name)))
      throw new ContentError(
        400,
        "A selected library image no longer exists. Choose or upload a replacement before saving.",
      );
  }
  return provider.save(collection, id, value, sha);
}
const json = (value, status = 200) =>
  Response.json(value, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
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
/** @param {Request} request @param {any} env @param {import('./github.js').ContentProvider} provider */
export async function contentApi(
  request,
  env,
  provider = contentProvider(env),
) {
  try {
    const url = new URL(request.url);
    if (
      ["/api/admin/content/summary", "/api/admin/content/deployment"].includes(
        url.pathname.replace(/\/$/, ""),
      )
    ) {
      if (request.method !== "GET")
        return json({ error: "Method not allowed." }, 405);
      const liveSha = await liveRevision(request, env);
      if (url.pathname.replace(/\/$/, "").endsWith("/deployment")) {
        const sha = z
          .string()
          .regex(/^[a-f0-9]{40}$/)
          .parse(url.searchParams.get("sha"));
        return json(await provider.deployment(sha, liveSha));
      }
      const results = await Promise.allSettled(
        collections.map(async (collection) => {
          const { items: rows, warnings = [] } =
            await provider.list(collection);
          return {
            collection,
            total: rows.length,
            drafts: rows.filter((row) => row.metadata.draft).length,
            warnings,
          };
        }),
      );
      const activity = await Promise.allSettled([provider.recent()]);
      const recent =
        activity[0].status === "fulfilled" ? activity[0].value : [];
      return json({
        collections: results.map((result, index) =>
          result.status === "fulfilled"
            ? result.value
            : {
                collection: collections[index],
                error: "Unable to load this collection.",
              },
        ),
        recent,
        activityError:
          activity[0].status === "rejected"
            ? "Recent activity is unavailable."
            : null,
        liveSha,
      });
    }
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
          : await listing(provider, collection),
      );
    const input = await boundedJson(request);
    const sha = z.string().regex(/^[a-f0-9]{40}$/);
    if (request.method === "DELETE") {
      const value = z.object({ sha }).strict().parse(input);
      const result = await provider.remove(collection, id, value.sha);
      return json({ ok: true, commitSha: result?.commitSha || null });
    }
    const schema = documentSchema(collection).extend(
      request.method === "POST" ? { id: slugSchema } : { sha },
    );
    const value = schema.parse(input);
    const item = await saveContent(
      provider,
      url.origin,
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
      return Response.json(
        {
          error: error.message,
          code: error.code,
          retryAfter: error.retryAfter,
        },
        {
          status: error.status,
          headers: {
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
            ...(error.retryAfter
              ? { "Retry-After": String(error.retryAfter) }
              : {}),
          },
        },
      );
    return json(
      { error: "Content could not be processed. Try again later." },
      500,
    );
  }
}

async function listing(provider, collection) {
  return provider.list(collection);
}
async function liveRevision(request, env) {
  try {
    if (!env.ASSETS) return null;
    const url = new URL("/build-info.json", request.url);
    const response = await env.ASSETS.fetch(
      new Request(url, { headers: { "Cache-Control": "no-cache" } }),
    );
    if (!response.ok) return null;
    const result = await response.json();
    return /^[a-f0-9]{40}$/.test(result.commit) ? result.commit : null;
  } catch {
    return null;
  }
}
