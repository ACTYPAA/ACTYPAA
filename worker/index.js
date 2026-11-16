import { createRemoteJWKSet, jwtVerify } from "jose";

import { contentApi } from "./cms/api.js";
import { mediaApi } from "./media/api.js";
import { settingsApi } from "./settings/api.js";
import { pluginApi } from "./cms/plugin.js";

const keySets = new Map();
const headers = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};
const json = (data, status = 200) => Response.json(data, { status, headers });
const local = (url, env) =>
  env.LOCAL_ADMIN === "true" &&
  ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);

export async function authorised(request, env, cms = false) {
  if (!cms && local(new URL(request.url), env)) return true;
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return false;
  try {
    const issuer = `https://${env.ACCESS_TEAM_DOMAIN}`;
    if (!keySets.has(issuer))
      keySets.set(
        issuer,
        createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`)),
      );
    const token = request.headers.get("Cf-Access-Jwt-Assertion");
    if (!token) return false;
    return await verifyAdminToken(token, keySets.get(issuer), env, cms);
  } catch {
    return false;
  }
}

/** Verify claims against a trusted key source; only the configured Access JWKS is used by the request handler. */
export async function verifyAdminToken(token, keys, env, cms = false) {
  const { payload } = await jwtVerify(token, keys, {
    issuer: `https://${env.ACCESS_TEAM_DOMAIN}`,
    audience: env.ACCESS_AUD,
    algorithms: ["RS256"],
    requiredClaims: ["exp", "iat", "sub"],
  });
  if (!cms) return true;
  return isCommitteeEmail(payload.email, env);
}

export function isCommitteeEmail(email, env) {
  const allowed = (env.CMS_ADMIN_EMAILS || "")
    .split(",")
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean);
  return (
    typeof email === "string" &&
    allowed.includes(email.toLowerCase())
  );
}

export function csv(rows) {
  const fields = ["id", "name", "email", "subscribedAt", "source"];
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
  const email = typeof data.email === "string" ? data.email.trim() : "";
  if (
    !name ||
    name.length > 120 ||
    /[\r\n\x00-\x1f]/.test(name) ||
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    ![true, "on"].includes(data.consent)
  ) {
    return json(
      { error: "Enter a name, valid email and consent to updates." },
      400,
    );
  }
  if (!env.SUBSCRIBERS)
    return json({ error: "Subscriptions are not configured yet." }, 503);
  const id = crypto.randomUUID();
  const record = {
    id,
    name,
    email,
    subscribedAt: new Date().toISOString(),
    source: "website",
  };
  await env.SUBSCRIBERS.put(`subscribers/${id}.json`, JSON.stringify(record), {
    httpMetadata: { contentType: "application/json" },
  });
  if (request.headers.get("Accept")?.includes("application/json"))
    return json({ ok: true });
  return new Response(null, {
    status: 303,
    headers: { ...headers, Location: "/subscribe/?success=1" },
  });
}

async function listAll(bucket) {
  const records = [];
  let cursor;
  do {
    const page = await bucket.list({
      prefix: "subscribers/",
      cursor,
      limit: 100,
    });
    // Bounded concurrency keeps object reads within Worker resource limits.
    for (let i = 0; i < page.objects.length; i += 10) {
      const batch = await Promise.all(
        page.objects.slice(i, i + 10).map(async ({ key }) => {
          const object = await bucket.get(key);
          return object ? object.json() : null;
        }),
      );
      records.push(...batch.filter(Boolean));
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return records.sort((a, b) => b.subscribedAt.localeCompare(a.subscribedAt));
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
    if (url.pathname === "/mcp")
      return pluginApi(request, env, authorised, isCommitteeEmail);
    const admin =
      path === "/admin" ||
      path.startsWith("/admin/") ||
      path === "/api/admin" ||
      path.startsWith("/api/admin/");
    if (admin && !(await authorised(request, env)))
      return json({ error: "Cloudflare Access sign-in required." }, 401);
    try {
      if (
        path === "/api/admin/content" ||
        path.startsWith("/api/admin/content/") ||
        path === "/api/admin/media" ||
        path.startsWith("/api/admin/media/") ||
        path === "/api/admin/settings" ||
        path.startsWith("/api/admin/settings/")
      ) {
        if (!(await authorised(request, env, true)))
          return json(
            { error: "An authorised committee identity is required." },
            403,
          );
        if (
          path === "/api/admin/settings" ||
          path.startsWith("/api/admin/settings/")
        )
          return await settingsApi(request, env);
        return path === "/api/admin/media" ||
          path.startsWith("/api/admin/media/")
          ? await mediaApi(request, env)
          : await contentApi(request, env);
      }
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
        if (!env.SUBSCRIBERS)
          return json({ error: "Subscriber storage is not configured." }, 503);
        const format = url.searchParams.get("format") || "json";
        if (path.endsWith("/export") && !["json", "csv"].includes(format))
          return json({ error: "Use csv or json." }, 400);
        const records = await listAll(env.SUBSCRIBERS);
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
      if (!admin) return response;
      const protectedResponse = new Response(response.body, response);
      for (const [key, value] of Object.entries(headers))
        protectedResponse.headers.set(key, value);
      protectedResponse.headers.set("X-Robots-Tag", "noindex, nofollow");
      return protectedResponse;
    } catch {
      return json(
        { error: "Something went wrong. Please try again later." },
        500,
      );
    }
  },
};
