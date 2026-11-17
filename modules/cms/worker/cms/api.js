import { boundedJson } from "../http.js";
export { boundedJson } from "../http.js";
import { saveContent } from "../../services/content.js";
export { saveContent } from "../../services/content.js";
import { z } from "zod";
import { slugSchema, createContentModel } from "../../lib/content.js";
import { contentProvider, ContentError } from "./github.js";
const json = (value, status = 200) =>
  Response.json(value, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
/** @param {Request} request @param {any} env @param {import('./github.js').ContentProvider} provider */
export async function contentApi(
  request,
  env,
  provider,
  config = provider?.config,
  revision,
) {
  const { collections, documentSchema } = createContentModel(config);
  provider ||= contentProvider(env, config);
  try {
    const url = new URL(request.url);
    if (
      ["/api/admin/content/summary", "/api/admin/content/deployment"].includes(
        url.pathname.replace(/\/$/, ""),
      )
    ) {
      if (request.method !== "GET")
        return json({ error: "Method not allowed." }, 405);
      const liveSha = revision ? await revision(request, env) : null;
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
      config,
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
