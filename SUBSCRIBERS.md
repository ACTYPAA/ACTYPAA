# ACTYPAA subscriber starter

The existing public pages remain static Astro HTML. `/subscribe/` uses a normal HTML form with a small progressive-enhancement script. Only `/admin/` hydrates React. A separate Worker handles `/api/subscribe`, `/api/admin/subscribers`, `/api/admin/export?format=csv|json` and guards admin HTML before serving Astro's built assets. No Astro server adapter or database is needed.

## Local development

1. Run `npm install`.
2. Copy `.dev.vars.example` to `.dev.vars` (ignored by Git).
3. Run `npm run build`, then `npm run preview:cloudflare`.
4. Open `http://localhost:8789/subscribe/` and `http://localhost:8789/admin/`.

Wrangler provides local R2 storage in `.wrangler/`, separate from the live bucket. `LOCAL_ADMIN=true` bypasses Access only for localhost/loopback requests; it is never a production authentication option. Without it, local admin requests return 401. Astro's development server alone does not run the API or Access guard. For public styling work use `npm run dev -- --background`; manage it with `npx astro dev status`, `npx astro dev logs`, and `npx astro dev stop`. Rebuild before checking changes through Wrangler.

Run `npm run verify` for endpoint tests, Astro checks and a static build.

## Cloudflare setup

1. Authenticate with `npx wrangler login` and create a private bucket: `npx wrangler r2 bucket create actypaa-subscribers`. Keep R2 public access and r2.dev access disabled.
2. In Zero Trust → Access → Applications create a self-hosted application for your actual domain. Add both `/admin` and `/api/admin` paths to the SAME application so they share its audience. Confirm the rules cover `/admin/`, nested paths, and exports. Allow only the organisers' explicit email addresses or identity group; do not use an Everyone or Bypass rule.
3. Set `ACCESS_TEAM_DOMAIN` in `wrangler.toml` to the bare team hostname (for example `your-team.cloudflareaccess.com`, without `https://`). Set `ACCESS_AUD` to the application's Audience (AUD) tag. Both must be present; admin otherwise fails closed.
4. Add your actual custom domain to the Worker in Cloudflare (or configure a Wrangler custom-domain route). No domain is assumed here. Deploy with `npm run deploy`. `workers.dev` and preview URLs are disabled to reduce alternate entry points. Keep `run_worker_first = true`: admin HTML must always pass through the Worker guard.
5. In a private browser window visit `/admin/` and confirm Access sign-in appears. Sign in with an allowed account, submit a signup, check the table and both exports. Sign out and verify the admin API/export are inaccessible. Verify denied accounts cannot enter. Repeat for any additional hostname you enable.

The Worker verifies Access JWT signatures, issuer, audience and expiry using Cloudflare's published keys. A supplied identity header alone grants no access. Never expose `dist/` via another public host: standalone static hosting does not provide this guard. Do not create a public cache rule for admin/API paths; their responses use `Cache-Control: no-store`.

## Storage and scope

Each accepted submission becomes `subscribers/<uuid>.json` with `id`, `name`, `email`, `subscribedAt` (UTC ISO timestamp), and `source`. Separate objects avoid concurrent append overwrites. Repeated emails deliberately create separate submissions; this is a submission register, not a deduplicated mailing service. The UI displays Canberra time. Exports include all submissions and CSV formula cells are escaped for safer spreadsheet opening.

This starter reads all R2 list pages and then objects, so it is intended for a small list. Add paginated UI and streaming exports before growing to thousands of submissions. No email delivery, double opt-in, unsubscribe service or deletion UI is included. Before collecting real addresses, agree on privacy/retention wording, who can export data, and a way to handle removal requests. The form's wording is starter copy.

Signup enforces consent, field limits, a 4 KiB request limit, a honeypot and same-origin browser submissions. These are not bot verification: add a Cloudflare rate-limiting rule for POST `/api/subscribe` and Turnstile if abuse warrants it. Never log names, emails or submission bodies.

References: [Astro React islands](https://docs.astro.build/en/guides/framework-components/), [Worker static assets](https://developers.cloudflare.com/workers/static-assets/binding/), [R2 bindings](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/), [Access JWT validation](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/).
