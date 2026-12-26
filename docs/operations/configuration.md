# Cloudflare Access and GitHub App configuration

For technical administrators. Never commit real credentials, private keys or `.dev.vars` files. The following are documented requirements, not a verified inventory of live infrastructure.

## Setup before enabling content editing

1. Create a GitHub App with **Repository contents: Read and write** and the automatically granted Metadata permission. Install it on **only the ACTYPAA repository**. No user OAuth, webhooks or browser GitHub credentials are needed. Optional build-check progress requires **Checks: Read**; grant that separately before configuring `GITHUB_DEPLOYMENT_CHECK`. Content writes continue to use the original contents-only token even if tracking permissions fail.
2. Generate the App private key. The Worker expects PEM **PKCS#8**, with `BEGIN PRIVATE KEY`. If GitHub supplies PKCS#1 (`BEGIN RSA PRIVATE KEY`), convert it locally with `openssl pkcs8 -topk8 -nocrypt -in app-private-key.pem -out app-private-key.pkcs8.pem`. Store key files outside the repository and never commit them.
3. Set the following Worker configuration. Use Cloudflare encrypted secrets (for example `npx wrangler secret put GITHUB_PRIVATE_KEY`) for the private key. The other entries may be Worker variables or encrypted secrets. Enter secrets interactively, never as command-line values.

| Variable                  | Value                                                                                 |
| ------------------------- | ------------------------------------------------------------------------------------- |
| `GITHUB_APP_ID`           | Numeric App ID as a string                                                            |
| `GITHUB_INSTALLATION_ID`  | Installation ID as a string                                                           |
| `GITHUB_PRIVATE_KEY`      | PKCS#8 PEM, real newlines or literal `\n` escapes                                     |
| `GITHUB_OWNER`            | Repository owner                                                                      |
| `GITHUB_REPO`             | Repository name, without `.git`                                                       |
| `GITHUB_BRANCH`           | Explicit branch tracked by the existing production build                              |
| `CMS_ADMIN_EMAILS`        | Comma-separated, exact committee email identities, case insensitive                   |
| `ACCESS_TEAM_DOMAIN`      | Existing bare Access team hostname                                                    |
| `ACCESS_AUD`              | Existing Access application's audience                                                |
| `GITHUB_DEPLOYMENT_CHECK` | Optional exact production GitHub check-run name; requires App Checks: Read            |
| `SITE_COMMIT_SHA`         | Optional build-only fallback for other CI providers; do not set a fixed runtime value |

4. Keep the existing Access application covering `/admin`, `/admin/*`, `/api/admin` and `/api/admin/*` on each enabled hostname (including any enabled `workers.dev` address). Use its existing audience and restrict the Access policy to committee identities. No new Access application or audience is required. The CMS additionally verifies signed JWTs, issuer, audience, required expiry/issued-at/subject claims and `CMS_ADMIN_EMAILS` on every content API request. Missing configuration fails closed. `LOCAL_ADMIN` **never bypasses CMS authentication**, even on localhost; it retains its existing subscriber-only development behavior.
5. Confirm the branch's protection rules permit installation commits, and the existing Cloudflare Git integration watches `GITHUB_BRANCH`. This repository contains no GitHub Actions deployment workflow; the external Cloudflare build configuration could not be verified from source. No automatic deployment wiring was changed.
6. After configuring credentials, verify with an authorised committee account and a denied account on the real Access-protected hostname. Use an isolated repository/branch and staging Cloudflare deployment for the first real create/edit/delete check. The current polish work has not made live GitHub commits or deployments.

Keep `run_worker_first = true` and do not host admin assets separately from the Worker. Existing `workers_dev` and preview URL settings were preserved; without a valid Access JWT the Worker rejects admin requests there too. No Cloudflare console settings were changed.

## Subscriber Access boundary

Existing Cloudflare Access JWT checks, audiences, issuer/signature/expiry checks and the local-only subscriber bypass remain unchanged. Cover `/admin`, `/admin/*`, `/api/admin` and `/api/admin/*` on every enabled hostname in the same Access application. Keep `run_worker_first = true`; do not expose static admin assets from another host or cache protected routes publicly. CMS uses its existing stricter authentication independently.

## Related documentation

- [Turnstile and Resend setup](subscriber-configuration.md)
- [Separate MCP OAuth setup](../reference/mcp.md)
- [Deployment](deployment.md)
- [Security and privacy](security.md)

[Documentation index](../index.md)
