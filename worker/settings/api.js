import { z } from "zod";
import { settingsSchema } from "../../src/lib/settings.js";
import { contentProvider, ContentError } from "../cms/github.js";
import { boundedJson } from "../cms/api.js";
import { GitHubSettingsProvider } from "./provider.js";
const headers = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};
const json = (value, status = 200) => Response.json(value, { status, headers });
export async function settingsApi(
  request,
  env,
  provider = new GitHubSettingsProvider(contentProvider(env)),
) {
  try {
    const url = new URL(request.url);
    if (url.pathname.replace(/\/$/, "") !== "/api/admin/settings")
      return json({ error: "Settings route not found." }, 404);
    if (!["GET", "PUT"].includes(request.method))
      return json({ error: "Use GET or PUT for Site Settings." }, 405);
    if (request.method === "GET") {
      const record = await provider.read();
      try {
        if (provider.programme) record.programme = await provider.programme();
      } catch {
        record.programmeError =
          "Programme validation is unavailable. Convention date changes cannot be published until it can be loaded.";
      }
      return json(record);
    }
    if (request.headers.get("Origin") !== url.origin)
      return json({ error: "Save settings from this website." }, 403);
    const value = z
      .object({
        sha: z.string().regex(/^[a-f0-9]{40}$/),
        settings: settingsSchema,
        programmeSha: z
          .string()
          .regex(/^[a-f0-9]{40}$/)
          .optional(),
        acknowledgeDemonstration: z.boolean().optional(),
      })
      .strict()
      .parse(await boundedJson(request, 24000));
    const current = await provider.read();
    if (current.sha !== value.sha)
      throw new ContentError(
        409,
        "Website settings changed. Review your edits against the latest settings.",
      );
    return json(
      await provider.save(value.settings, value.sha, {
        ...value,
        baselineConvention: current.settings.convention,
      }),
    );
  } catch (error) {
    if (error instanceof z.ZodError)
      return json(
        {
          error: "Check the highlighted settings fields.",
          fields: error.issues.map((issue) => ({
            path: issue.path.join(".").replace(/^settings\./, ""),
            message: issue.message,
          })),
        },
        400,
      );
    if (error instanceof ContentError)
      return Response.json(
        {
          error:
            error.status === 404
              ? "Site Settings were not found in the configured repository. Ask a maintainer to complete setup."
              : error.message,
          fields: error.fields,
          code: error.code,
          retryAfter: error.retryAfter,
        },
        {
          status: error.status,
          headers: {
            ...headers,
            ...(error.retryAfter
              ? { "Retry-After": String(error.retryAfter) }
              : {}),
          },
        },
      );
    return json(
      {
        error:
          "Site Settings could not be loaded or saved. Your edits are preserved; reload the latest version before retrying a save.",
      },
      502,
    );
  }
}
