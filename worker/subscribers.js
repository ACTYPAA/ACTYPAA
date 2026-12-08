export class SubscriberError extends Error {
  constructor(service, status = 503, diagnosticStatus = status) {
    super("Subscriptions are temporarily unavailable. Please try again later.");
    this.status = status;
    // Only fixed service identifiers and numeric status codes; never upstream bodies/URLs.
    console.warn("subscriber_service_failure", service, diagnosticStatus);
  }
}
export async function externalJson(url, options, service) {
  try {
    const response = await fetch(url, {
      ...options,
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      return { status: response.status };
    }
    return { status: response.status, data: await response.json() };
  } catch {
    throw new SubscriberError(service);
  }
}
export function requireResend(env) {
  if (!env.RESEND_API_KEY?.trim() || !env.RESEND_SEGMENT_ID?.trim())
    throw new SubscriberError("configuration");
}
async function api(env, path, method = "GET", body) {
  requireResend(env);
  return externalJson(
    `https://api.resend.com${path}`,
    {
      method,
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    },
    "resend",
  );
}
function checked(result) {
  if (!result.data || result.status >= 300)
    throw new SubscriberError(
      "resend",
      result.status === 429 ? 429 : 503,
      result.status,
    );
  return result.data;
}
function contact(data) {
  if (
    !data ||
    typeof data.id !== "string" ||
    !data.id ||
    typeof data.email !== "string" ||
    !data.email ||
    typeof data.unsubscribed !== "boolean" ||
    typeof data.created_at !== "string" ||
    !Number.isFinite(Date.parse(data.created_at)) ||
    [data.first_name, data.last_name].some(
      (name) => name != null && typeof name !== "string",
    )
  )
    throw new SubscriberError("resend_response");
  return data;
}
async function getContact(env, email) {
  const result = await api(env, `/contacts/${encodeURIComponent(email)}`);
  if (result.status === 404) return null;
  const found = contact(checked(result));
  if (found.email.trim().toLowerCase() !== email.trim().toLowerCase())
    throw new SubscriberError("resend_response");
  return found;
}
export async function subscribeContact(env, name, email) {
  let existing = await getContact(env, email);
  let created = false;
  if (!existing) {
    // Omit unsubscribed: never overwrite a status if creation races another request.
    const result = await api(env, "/contacts", "POST", {
      email,
      first_name: name,
    });
    if (result.status !== 409) {
      const data = checked(result);
      if (typeof data.id !== "string" || !data.id)
        throw new SubscriberError("resend_response");
      created = true;
    }
    // Read back the authoritative status even after a duplicate/racing create.
    existing = await getContact(env, email);
    if (!existing) throw new SubscriberError("resend_response");
  }
  if (existing.unsubscribed) return "unsubscribed";
  const result = checked(
    await api(
      env,
      `/contacts/${encodeURIComponent(existing.id)}/segments/${encodeURIComponent(env.RESEND_SEGMENT_ID)}`,
      "POST",
    ),
  );
  if (result.id !== env.RESEND_SEGMENT_ID)
    throw new SubscriberError("resend_response");
  return created ? "created" : "existing";
}
export async function listSubscribers(env) {
  const rows = new Map();
  const cursors = new Set();
  let after;
  do {
    const query = new URLSearchParams({
      segment_id: env.RESEND_SEGMENT_ID || "",
      limit: "100",
    });
    if (after) query.set("after", after);
    const page = checked(await api(env, `/contacts?${query}`));
    if (!Array.isArray(page.data) || typeof page.has_more !== "boolean")
      throw new SubscriberError("resend_response");
    for (const item of page.data) {
      const c = contact(item);
      rows.set(c.id, {
        id: c.id,
        name: [c.first_name, c.last_name].filter(Boolean).join(" "),
        email: c.email,
        subscribedAt: new Date(c.created_at).toISOString(),
        source: "resend",
        status: c.unsubscribed ? "unsubscribed" : "subscribed",
      });
    }
    after = page.has_more ? page.data.at(-1)?.id : undefined;
    if (page.has_more && (!after || cursors.has(after)))
      throw new SubscriberError("resend_pagination");
    cursors.add(after);
    if (cursors.size > 500) throw new SubscriberError("resend_list_limit");
  } while (after);
  return [...rows.values()].sort((a, b) =>
    b.subscribedAt.localeCompare(a.subscribedAt),
  );
}
export async function verifyChallenge(request, env, token) {
  if (!env.TURNSTILE_SECRET_KEY?.trim())
    throw new SubscriberError("configuration");
  if (typeof token !== "string" || !token.trim() || token.length > 2048)
    return false;
  const body = new URLSearchParams({
    secret: env.TURNSTILE_SECRET_KEY,
    response: token,
  });
  // CF-Connecting-IP is trusted only on Cloudflare, never arbitrary forwarded headers.
  if (request.cf && request.headers.get("CF-Connecting-IP"))
    body.set("remoteip", request.headers.get("CF-Connecting-IP"));
  const result = await externalJson(
    "https://challenges.cloudflare.com/turnstile/v0/siteverify",
    { method: "POST", body },
    "turnstile",
  );
  if (!result.data || typeof result.data.success !== "boolean")
    throw new SubscriberError("turnstile", 503, result.status);
  return (
    result.data.success === true &&
    result.data.hostname === new URL(request.url).hostname &&
    result.data.action === "subscribe"
  );
}
