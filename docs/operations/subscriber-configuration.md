# Turnstile and Resend configuration

For technical administrators. Use separate preview credentials and Segment; do not test against the real mailing list.

## Configuration

| Variable                    | Where                                       | Purpose                                  |
| --------------------------- | ------------------------------------------- | ---------------------------------------- |
| `PUBLIC_TURNSTILE_SITE_KEY` | Astro build environment / local `.env`      | Public widget key; requires a rebuild    |
| `TURNSTILE_SECRET_KEY`      | Encrypted Worker secret / local `.dev.vars` | Server-side Siteverify credential        |
| `RESEND_API_KEY`            | Encrypted Worker secret / local `.dev.vars` | Resend Contacts read/write access        |
| `RESEND_SEGMENT_ID`         | Worker variable / local `.dev.vars`         | Required ACTYPAA mailing list Segment ID |

Never put either secret in a `PUBLIC_` variable, source, build arguments visible in logs, or client React. `.env.example` and `.dev.vars.example` contain only placeholders. Existing Access and GitHub configuration remains required and unchanged.

### Cloudflare Turnstile

1. In Cloudflare Dashboard → Turnstile, create a **Managed** widget for ACTYPAA.
2. Restrict it to `actypaa.org.au` and any actual additional hostname serving the forms, such as `www.actypaa.org.au` if used. Hostnames contain no scheme, port or path. Add only preview hostnames you deliberately test, preferably with a separate preview widget. Do not broadly allow arbitrary preview sites.
3. Set `PUBLIC_TURNSTILE_SITE_KEY` in the Cloudflare **build** environment and rebuild. A missing public key displays an unavailable message and disables submission. Wrangler runtime variables cannot change already-built HTML.
4. Store the matching secret securely:

```sh
npx wrangler secret put TURNSTILE_SECRET_KEY
```

The official script creates the hidden `cf-turnstile-response` field for enhanced and ordinary URL-encoded HTML posts. Turnstile itself requires JavaScript: the native fallback works when the enhancement module fails but the widget script runs, not with all JavaScript disabled. Keyboard interaction and field labels remain native; status feedback is announced in a polite live region. The responsive widget spans the form grid. The enhancement locks submission during requests, preserves fields on errors and resets the consumed challenge after every attempt. Expired/error callbacks explain how to retry. If the script is blocked, submission cannot pass verification; reload after allowing `challenges.cloudflare.com`.

Every non-honeypot signup verifies Siteverify before any Resend request. The Worker requires `success: true`, the exact request hostname, and action `subscribe`. The client IP is supplied only from `CF-Connecting-IP` when Cloudflare request metadata is present, never from arbitrary forwarded headers. Missing secrets, mismatched hosts/actions, invalid/expired/reused tokens, malformed replies, network errors and timeouts fail closed. Tokens expire after five minutes and must not be reused. If an external Content Security Policy is configured, allow the official script and frame origin `https://challenges.cloudflare.com`.

### Resend

1. In Resend, create/select the ACTYPAA **Segment** under Contacts → Segments and copy its ID. This uses current account-wide Contacts, not deprecated Audience-scoped endpoints.
2. Create a dedicated API key in Resend → API Keys with permission to read/create Contacts and manage Segment membership (Full access if the dashboard offers only Full access and Sending access). A sending-only key is insufficient. Keep the key server-side and rotate it through Worker secrets.
3. Set `RESEND_SEGMENT_ID` as a Worker variable. Use your actual ID, not a source-code default. For reproducible deployment, add it to `[vars]` and `[previews.vars]` in private deployment configuration or supply it via your deployment pipeline, for example `npx wrangler deploy --var RESEND_SEGMENT_ID:<segment-id>` when deployment is separately approved. Do not rely on a dashboard variable that a later Wrangler deploy overwrites. Preview should use its own Segment and credentials; do not test against the real list.
4. Store the API key:

```sh
npx wrangler secret put RESEND_API_KEY
```

Apply matching configuration to preview versions through the existing Cloudflare preview workflow. No preview environment or production deployment is created by this change. Preserve all existing unrelated Wrangler variables when configuring the list.

## Related documentation

- [Provider behaviour and response validation](../reference/subscriptions.md)
- [Access protection](configuration.md)
- [Local setup](../development/getting-started.md)
- [Legacy migration](r2-migration.md)

[Documentation index](../index.md)
