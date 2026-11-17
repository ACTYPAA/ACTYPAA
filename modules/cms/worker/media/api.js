import { z } from "zod";
import { contentProvider, ContentError } from "../cms/github.js";
import { boundedJson } from "../http.js";
import { mediaName, altSchema, MAX_MEDIA_BYTES } from "../../lib/media.js";
import { GitHubMediaProvider, unbase64 } from "./provider.js";
import { validateImage } from "./image.js";
const headers = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};
const json = (data, status = 200, extra = {}) =>
  Response.json(data, { status, headers: { ...headers, ...extra } });
const defaultDecode = async (buffer) =>
  (await import("./runtime.js")).decodeWebP(buffer);
export async function mediaApi(
  request,
  env,
  provider,
  config = provider?.config,
  decode = defaultDecode,
) {
  provider ||= new GitHubMediaProvider(contentProvider(env, config), config);
  try {
    const url = new URL(request.url);
    const parts = url.pathname.replace(/\/$/, "").split("/").slice(4);
    const [name, action] = parts;
    if (
      parts.length > 2 ||
      (name && !mediaName.safeParse(name).success) ||
      (action && !["preview", "references"].includes(action))
    )
      return json({ error: "Media not found." }, 404);
    if (
      !["GET", "POST", "PUT", "DELETE"].includes(request.method) ||
      (request.method === "POST" && name) ||
      (["PUT", "DELETE"].includes(request.method) && (!name || action)) ||
      (action && request.method !== "GET")
    )
      return json({ error: "Method not allowed." }, 405);
    if (
      request.method !== "GET" &&
      request.headers.get("Origin") !== url.origin
    )
      return json({ error: "Submit media changes from this website." }, 403);
    if (request.method === "GET") {
      if (!name) return json(await provider.list());
      if (action === "references")
        return json({ references: await provider.references(name) });
      const result = await provider.read(name);
      if (action === "preview") {
        const image = await validateImage(result.bytes, decode);
        return new Response(image.bytes, {
          headers: {
            ...headers,
            "Content-Type": "image/webp",
            "Content-Security-Policy": "default-src 'none'; sandbox",
            "Content-Disposition": `inline; filename="${name}"`,
          },
        });
      }
      return json({ item: result.item });
    }
    const input = await boundedJson(
      request,
      request.method === "POST" ? 1100000 : 4096,
    );
    if (request.method === "POST") {
      if (
        typeof input?.content === "string" &&
        input.content.length > Math.ceil(MAX_MEDIA_BYTES / 3) * 4
      )
        throw new ContentError(
          413,
          "Optimised images must be 750 KiB or smaller.",
        );
      const data = z
        .object({
          name: z.string().min(1).max(200),
          uploadId: z.uuid(),
          alt: altSchema,
          content: z
            .string()
            .min(4)
            .max(Math.ceil(MAX_MEDIA_BYTES / 3) * 4)
            .regex(
              /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/,
            ),
        })
        .strict()
        .parse(input);
      const image = await validateImage(unbase64(data.content), decode);
      return json({ item: await provider.upload(data, image) }, 201);
    }
    const sha = z.string().regex(/^[a-f0-9]{40}$/);
    if (request.method === "PUT") {
      const data = z
        .object({ sha, alt: altSchema, revision: sha })
        .strict()
        .parse(input);
      return json({
        item: await provider.update(name, data.sha, data.alt, data.revision),
      });
    }
    const data = z.object({ sha }).strict().parse(input);
    return json({ ok: true, ...(await provider.remove(name, data.sha)) });
  } catch (error) {
    if (error instanceof z.ZodError)
      return json(
        { error: "Check the image name, description and upload size." },
        400,
      );
    if (error instanceof ContentError)
      return json(
        {
          error: error.message,
          code: error.code,
          references: error.references,
          retryAfter: error.retryAfter,
        },
        error.status,
        error.retryAfter ? { "Retry-After": String(error.retryAfter) } : {},
      );
    return json(
      {
        error:
          "The media operation could not be completed. Refresh the library to check whether the upload was saved before retrying.",
      },
      502,
    );
  }
}
