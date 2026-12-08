export class SubscriberError extends Error {
  constructor(service, status = 503, diagnosticStatus = status, operation) {
    super("Subscriptions are temporarily unavailable. Please try again later.");
    this.status = status;
    // Operation names are fixed at call sites; never log URLs, errors or upstream bodies.
    console.warn(
      "subscriber_service_failure",
      service,
      diagnosticStatus,
      ...(operation ? [operation] : []),
    );
  }
}
export async function externalJson(url, options, service, operation) {
  try {
    const response = await fetch(url, {
      ...options,
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      return { status: response.status };
    }
    try {
      return { status: response.status, data: await response.json() };
    } catch (error) {
      if (error instanceof SyntaxError)
        return { status: response.status, invalidJson: true };
      throw error;
    }
  } catch {
    throw new SubscriberError(service, 503, 503, operation);
  }
}
export function requireResend(env) {
  if (!env.RESEND_API_KEY?.trim() || !env.RESEND_SEGMENT_ID?.trim())
    throw new SubscriberError("configuration");
}
async function api(env, operation, path, method = "GET", body) {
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
    operation,
  );
}
const object = (data) =>
  data !== null && typeof data === "object" && !Array.isArray(data);
const nonempty = (value) =>
  typeof value === "string" && value.trim().length > 0;
function invalidResponse(
  operation,
  result,
  expectedFields,
  invalidFields,
  reason = "invalid_fields",
) {
  const data = result.data;
  const keys = object(data) ? Object.keys(data) : [];
  // Only allowlisted field NAMES are logged. Even unknown keys can contain personal data.
  console.warn("subscriber_response_invalid", operation, {
    status: result.status,
    shape: data === null ? "null" : Array.isArray(data) ? "array" : typeof data,
    expectedFields,
    observedFields: expectedFields.filter((key) => keys.includes(key)),
    unexpectedFieldCount: keys.filter((key) => !expectedFields.includes(key))
      .length,
    invalidFields,
    reason,
  });
  return new SubscriberError("resend_response", 503, result.status, operation);
}
function checked(result, operation) {
  if (result.status < 200 || result.status >= 300)
    throw new SubscriberError(
      "resend",
      result.status === 429 ? 429 : 503,
      result.status,
      operation,
    );
  if (result.invalidJson)
    throw invalidResponse(operation, result, [], [], "invalid_json");
  return result.data;
}
function contact(result, operation) {
  const data = checked(result, operation);
  const validators = {
    id: nonempty,
    email: nonempty,
    unsubscribed: (value) => typeof value === "boolean",
    created_at: (value) =>
      typeof value === "string" && Number.isFinite(Date.parse(value)),
    first_name: (value) => value == null || typeof value === "string",
    last_name: (value) => value == null || typeof value === "string",
  };
  const invalid = Object.keys(validators).filter(
    (key) => !object(data) || !validators[key](data[key]),
  );
  if (invalid.length)
    throw invalidResponse(operation, result, Object.keys(validators), invalid);
  return data;
}
function acknowledgement(result, operation) {
  const data = checked(result, operation);
  if (!object(data) || !nonempty(data.id))
    throw invalidResponse(operation, result, ["id"], ["id"]);
  return data;
}
async function getContact(
  env,
  email,
  operation = "retrieve_contact",
  required = false,
) {
  const result = await api(
    env,
    operation,
    `/contacts/${encodeURIComponent(email)}`,
  );
  if (result.status === 404) {
    if (required)
      throw invalidResponse(
        operation,
        result,
        ["id", "email", "unsubscribed"],
        ["id", "email", "unsubscribed"],
        "missing_after_create",
      );
    return null;
  }
  const found = contact(result, operation);
  if (found.email.trim().toLowerCase() !== email.trim().toLowerCase())
    throw invalidResponse(
      operation,
      result,
      ["email"],
      ["email"],
      "email_mismatch",
    );
  return found;
}
export async function subscribeContact(env, name, email) {
  let existing = await getContact(env, email);
  let created = false;
  if (!existing) {
    // Omit unsubscribed: never overwrite a status if creation races another request.
    const result = await api(env, "create_contact", "/contacts", "POST", {
      email,
      first_name: name,
    });
    if (result.status !== 409) {
      acknowledgement(result, "create_contact");
      created = true;
    }
    // No automatic write retry. A later submission looks up the authoritative contact first.
    existing = await getContact(env, email, "retrieve_created_contact", true);
  }
  if (existing.unsubscribed) return "unsubscribed";
  const result = await api(
    env,
    "add_to_segment",
    `/contacts/${encodeURIComponent(existing.id)}/segments/${encodeURIComponent(env.RESEND_SEGMENT_ID)}`,
    "POST",
  );
  // The response is {id: string}, NOT a guarantee that id equals the Segment ID.
  // Resend's official SDK tests return the Contact ID; the docs example shows a Segment ID.
  acknowledgement(result, "add_to_segment");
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
    const result = await api(env, "list_contacts", `/contacts?${query}`);
    const page = checked(result, "list_contacts");
    if (
      !object(page) ||
      !Array.isArray(page.data) ||
      typeof page.has_more !== "boolean"
    )
      throw invalidResponse(
        "list_contacts",
        result,
        ["data", "has_more"],
        ["data", "has_more"].filter(
          (key) =>
            !object(page) ||
            (key === "data"
              ? !Array.isArray(page.data)
              : typeof page.has_more !== "boolean"),
        ),
      );
    for (const item of page.data) {
      const c = contact({ status: result.status, data: item }, "list_contacts");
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
      throw new SubscriberError(
        "resend_pagination",
        503,
        result.status,
        "list_contacts",
      );
    cursors.add(after);
    if (cursors.size > 500)
      throw new SubscriberError(
        "resend_list_limit",
        503,
        result.status,
        "list_contacts",
      );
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
