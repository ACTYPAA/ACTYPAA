export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
    public fields: Record<string, string> = {},
    public retryAfter?: number,
  ) {
    super(message);
  }
}
export async function adminApi(
  path: string,
  method = "GET",
  body?: unknown,
  signal?: AbortSignal,
) {
  return requestAdmin(`/api/admin/content/${path}`, method, body, signal);
}
export async function settingsRequest(method = "GET", body?: unknown) {
  return requestAdmin("/api/admin/settings", method, body);
}
async function requestAdmin(
  url: string,
  method: string,
  body?: unknown,
  signal?: AbortSignal,
) {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      cache: "no-store",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: signal || AbortSignal.timeout(45000),
    });
  } catch {
    throw new ApiError(
      method === "GET"
        ? "The request timed out or the network is unavailable. Try refreshing."
        : "The save result could not be confirmed. Check the latest repository version before retrying.",
      502,
      method === "GET" ? undefined : "uncertain_write",
    );
  }
  if (response.redirected || response.status === 401)
    throw new ApiError(
      "Your sign-in has expired. Reload this page to sign in again.",
      401,
    );
  let data;
  try {
    data = await response.json();
  } catch {
    throw new ApiError(
      "Unable to read the server response. Check your sign-in and the latest repository version before retrying.",
      response.status,
    );
  }
  if (!response.ok)
    throw new ApiError(
      data.error || "The operation failed.",
      response.status,
      data.code,
      Object.fromEntries(
        (data.fields || []).map((f: { path: string; message: string }) => [
          f.path,
          f.message,
        ]),
      ),
      data.retryAfter,
    );
  return data;
}
