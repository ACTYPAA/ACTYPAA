import {
  listSubscribers,
  subscribeContact,
  verifyChallenge,
  requireResend,
  SubscriberError,
} from "./subscribers.js";
import {
  createAccessAuthorizer,
  isAllowedEmail,
} from "../modules/cms/security.js";
import { siteOrigin } from "../src/data/site-identity.mjs";
import { createHostCms } from "./cms-host.js";
const headers = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};
const json = (data, status = 200) => Response.json(data, { status, headers });
const local = (url, env) =>
  env.LOCAL_ADMIN === "true" &&
  ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);

const accessAuthorise = createAccessAuthorizer();
export async function authorised(request, env, cms = false) {
  if (!cms && local(new URL(request.url), env)) return true;
  return accessAuthorise(request, env, cms);
}
export {
  verifyAdminToken,
  isAllowedEmail as isCommitteeEmail,
} from "../modules/cms/security.js";

export function csv(rows) {
  const fields = ["id", "name", "email", "subscribedAt", "source", "status"];
  const cell = (value) => {
    let text = String(value ?? "");
    if (/^[\s]*[=+@-]/.test(text) || /^[\t\r\n]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  };
  return (
    "\uFEFF" +
    [
      fields.join(","),
      ...rows.map((row) => fields.map((key) => cell(row[key])).join(",")),
    ].join("\r\n") +
    "\r\n"
  );
}

async function subscribe(request, env) {
  const url = new URL(request.url);
  if (request.headers.get("Origin") !== url.origin)
    return json({ error: "Please submit from this website." }, 403);
  // Read a bounded stream: Content-Length alone is not trustworthy.
  const reader = request.body?.getReader();
  if (!reader) return json({ error: "Missing submission." }, 400);
  let size = 0;
  const chunks = [];
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 4096) {
      await reader.cancel();
      return json({ error: "Submission too large." }, 413);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  let data;
  try {
    const text = new TextDecoder().decode(bytes);
    const type = request.headers.get("Content-Type")?.split(";")[0];
    if (type === "application/json") data = JSON.parse(text);
    else if (type === "application/x-www-form-urlencoded")
      data = Object.fromEntries(new URLSearchParams(text));
    else return json({ error: "Unsupported submission format." }, 415);
  } catch {
    return json({ error: "Invalid submission." }, 400);
  }
  if (!data || typeof data !== "object")
    return json({ error: "Invalid submission." }, 400);
  if (data.website) return json({ ok: true });
  const name = typeof data.name === "string" ? data.name.trim() : "";
  const email =
    typeof data.email === "string" ? data.email.trim().toLowerCase() : "";
  if (
    !name ||
    name.length > 120 ||
    /[\r\n\x00-\x1f]/.test(name) ||
    email.length > 254 ||
    /[\x00-\x1f\x7f]/.test(email) ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    ![true, "on"].includes(data.consent)
  ) {
    return json(
      { error: "Enter a name, valid email and consent to updates." },
      400,
    );
  }
  requireResend(env);
  if (!(await verifyChallenge(request, env, data["cf-turnstile-response"])))
    return json({ error: "Please complete the security check again." }, 400);
  await subscribeContact(env, name, email);
  if (request.headers.get("Accept")?.includes("application/json"))
    return json({
      ok: true,
      message:
        "Thanks. Your request has been processed. Existing email preferences are respected.",
    });
  return new Response(null, {
    status: 303,
    headers: { ...headers, Location: "/subscribe/?success=1" },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (
      request.method === "GET" &&
      url.pathname === "/.well-known/oauth-protected-resource/mcp" &&
      env.CMS_PLUGIN_RESOURCE === `${url.origin}/mcp` &&
      env.ACCESS_TEAM_DOMAIN
    ) {
      return Response.json(
        {
          resource: env.CMS_PLUGIN_RESOURCE,
          authorization_servers: [`https://${env.ACCESS_TEAM_DOMAIN}`],
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    const path = url.pathname.replace(/\/+$/, "") || "/";
    const cms = createHostCms(authorised, isAllowedEmail);
    if (url.pathname === "/mcp") return cms.handle(request, env);
    const admin =
      path === "/admin" ||
      path.startsWith("/admin/") ||
      path === "/api/admin" ||
      path.startsWith("/api/admin/");
    if (admin && !(await authorised(request, env)))
      return json({ error: "Cloudflare Access sign-in required." }, 401);
    try {
      if (cms.matches(request)) return await cms.handle(request, env);
      if (path === "/api/subscribe") {
        if (request.method !== "POST")
          return new Response("Method not allowed", {
            status: 405,
            headers: { ...headers, Allow: "POST" },
          });
        return await subscribe(request, env);
      }
      if (path.startsWith("/api/admin/")) {
        if (request.method !== "GET")
          return new Response("Method not allowed", {
            status: 405,
            headers: { ...headers, Allow: "GET" },
          });
        if (!["/api/admin/subscribers", "/api/admin/export"].includes(path))
          return json({ error: "Not found." }, 404);
        const format = url.searchParams.get("format") || "json";
        if (path.endsWith("/export") && !["json", "csv"].includes(format))
          return json({ error: "Use csv or json." }, 400);
        const records = await listSubscribers(env);
        if (path.endsWith("/subscribers"))
          return json({ subscribers: records });
        return new Response(
          format === "csv" ? csv(records) : JSON.stringify(records, null, 2),
          {
            headers: {
              ...headers,
              "Content-Type":
                format === "csv"
                  ? "text/csv; charset=utf-8"
                  : "application/json",
              "Content-Disposition": `attachment; filename="actypaa-subscribers.${format}"`,
            },
          },
        );
      }
      const response = await env.ASSETS.fetch(request);
      const previewHtml =
        url.origin !== siteOrigin &&
        response.headers.get("Content-Type")?.includes("text/html");
      if (!admin && !previewHtml) return response;
      const protectedResponse = new Response(response.body, response);
      if (admin) {
        for (const [key, value] of Object.entries(headers))
          protectedResponse.headers.set(key, value);
      }
      protectedResponse.headers.set("X-Robots-Tag", "noindex, nofollow");
      return protectedResponse;
    } catch (error) {
      if (error instanceof SubscriberError)
        return json({ error: error.message }, error.status);
      return json(
        { error: "Something went wrong. Please try again later." },
        500,
      );
    }
  },
};
