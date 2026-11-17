export async function liveRevision(request, env) {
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
