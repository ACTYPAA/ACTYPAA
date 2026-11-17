import { createRemoteJWKSet, jwtVerify } from "jose";
export function isAllowedEmail(email, env) {
  const allowed = (env.CMS_ADMIN_EMAILS || "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  return typeof email === "string" && allowed.includes(email.toLowerCase());
}
export async function verifyAdminToken(token, keys, env, cms = false) {
  const { payload } = await jwtVerify(token, keys, {
    issuer: `https://${env.ACCESS_TEAM_DOMAIN}`,
    audience: env.ACCESS_AUD,
    algorithms: ["RS256"],
    requiredClaims: ["exp", "iat", "sub"],
  });
  return !cms || isAllowedEmail(payload.email, env);
}
// No development bypass. A host may separately choose a local-only subscriber policy.
export function createAccessAuthorizer() {
  const keySets = new Map();
  return async (request, env, cms = false) => {
    if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return false;
    try {
      const issuer = `https://${env.ACCESS_TEAM_DOMAIN}`;
      if (!keySets.has(issuer))
        keySets.set(
          issuer,
          createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`)),
        );
      const token = request.headers.get("Cf-Access-Jwt-Assertion");
      return (
        !!token &&
        (await verifyAdminToken(token, keySets.get(issuer), env, cms))
      );
    } catch {
      return false;
    }
  };
}
