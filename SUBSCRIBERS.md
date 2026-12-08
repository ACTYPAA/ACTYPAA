# ACTYPAA subscriptions

Astro stays static. The shared `SubscribeForm.astro` protects the homepage and `/subscribe/` with Cloudflare Turnstile. The Worker alone calls Resend Contacts and Segments through native `fetch`. No database, SDK, email send, welcome message, broadcast or double opt-in is introduced.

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

## Subscription and status behaviour

`POST /api/subscribe` accepts JSON or URL-encoded forms. It enforces POST, same-origin requests, a streamed 4 KiB limit, name/email limits, honeypot and explicit checkbox consent. Email is trimmed and lowercased. Single opt-in means no confirmation email is sent.

The Worker looks up `GET /contacts/{email}` first. A missing contact is created with `POST /contacts` using the full submitted name as `first_name` (no unreliable splitting), then read back. Existing names are retained so an unauthenticated duplicate submission cannot overwrite someone's profile. Duplicate creation conflicts are resolved by reading the contact, not retrying creation. The code never sends `unsubscribed: false`, updates Topics, or clears suppression records. If the contact is globally unsubscribed, it makes no write and returns the same neutral public acknowledgement. Otherwise `POST /contacts/{id}/segments/{segment_id}` must return a successful HTTP response and a valid `{ id: string }` acknowledgement before success. Existing active contacts may be added to the Segment after explicit consent. A contact created before a failed membership request can be completed by a later verified submission.

New, existing and unsubscribed outcomes are distinguished internally. All use the same public response: “Your request has been processed. Existing email preferences are respected.” This avoids exposing whether an address is registered or unsubscribed. An unsubscribe is never reversed by the form or migration; organisers must manage any separately requested resubscription in Resend after appropriate review. Do not delete unsubscribed Contacts as routine cleanup: retaining their status prevents later import from treating them as new. Resend remains authoritative for status and delivery suppressions; subscription status alone is not a deliverability guarantee. Existing Topic opt-outs and suppressions remain untouched. No email is sent here; any future sending workflow must respect Resend preferences, suppressions and unsubscribe links.

Provider requests use eight-second timeouts, including response decoding. No automatic write retries occur after timeouts or other ambiguous results. Transient provider errors never become success. Public errors are short; authentication, validation, malformed-response and configuration failures return 503, while Resend throttling returns 429. Diagnostics contain fixed service/operation identifiers, HTTP status codes and allowlisted response-shape metadata, never names, emails, keys, tokens, URLs, unexpected field names or upstream bodies. Inspect provider status/configuration without copying personal data into logs. Add a Cloudflare rate-limiting rule for POST `/api/subscribe` as appropriate for traffic; provider rate limits are shared across the Resend team.

## Resend response validation and diagnostics

The Worker uses raw HTTP JSON, not the SDK's outer `{ data, error }` wrapper. The current API responses are:

| Operation                                  | Expected response                                                                                                           |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| Create Contact                             | Flat `{ object: "contact", id: string }`; profile fields are not returned by creation                                       |
| Retrieve Contact / retrieve after creation | Flat contact with `id`, `email`, `unsubscribed`, `created_at`; nullable name fields and additional properties are supported |
| Add Contact to Segment                     | Flat `{ id: string }` after successful HTTP status; no promise that this ID equals the Segment ID                           |
| List Contacts                              | `{ object: "list", data: Contact[], has_more: boolean }` with cursor pagination                                             |

A previous validator required the segment-add response ID to equal `RESEND_SEGMENT_ID`. The [API docs example](https://resend.com/docs/api-reference/contacts/add-contact-to-segment) uses a Segment ID, but [Resend's official SDK tests](https://github.com/resend/resend-node/blob/main/src/contacts/segments/contact-segments.spec.ts) return the Contact ID. The response interface only specifies `id: string`. Treating an example value as an identity guarantee rejected successful operations. Tests now cover both examples and keep meaningful validation: successful HTTP status, a flat object and a nonblank string ID are required; an empty response, an SDK wrapper, malformed JSON or missing/wrong-type ID remains an error. Contact identity, boolean unsubscribe status and valid creation dates remain validated. The documented timestamp format with a space and `+00` offset is covered as well as ISO dates.

This validation failure can happen **after the contact and Segment membership already exist**. On a later verified submission the Worker looks up the existing contact first, respects any unsubscribe, and submits membership without creating another contact. A failure or timeout after a write does not trigger an automatic retry, rollback, unsubscribe change or false success. Do not delete contacts or re-import the list to recover from this error.

Response diagnostics now identify `retrieve_contact`, `create_contact`, `retrieve_created_contact`, `add_to_segment` or `list_contacts`, for example:

`subscriber_response_invalid add_to_segment`

Metadata includes upstream HTTP status, root JSON type, fixed expected field names, observed **allowlisted** field names, invalid/missing field names and a fixed reason. Unknown keys are counted, never printed: even an unexpected key can contain an email address. HTTP/network failures also carry the operation name. Browser error text remains unchanged. The older `subscriber_service_failure resend_response 503` message alone cannot identify which validation failed; confirming the exact production branch requires the new diagnostics after a separately approved deployment. This fix reproduces and corrects the SDK-compatible response rejection using mocks without querying or modifying live contacts.

## Administration

Existing Cloudflare Access JWT checks, audiences, issuer/signature/expiry checks and the local-only subscriber bypass remain unchanged. Cover `/admin`, `/admin/*`, `/api/admin` and `/api/admin/*` on every enabled hostname in the same Access application. Keep `run_worker_first = true`; do not expose static admin assets from another host or cache protected routes publicly. CMS uses its existing stricter authentication independently.

`GET /api/admin/subscribers` lists only the configured Segment with `GET /contacts?segment_id=...&limit=100&after=...`. All pages are retrieved sequentially and deduplicated by contact ID before sorting newest first. The directory shows subscription status and counts only non-unsubscribed Contacts as subscribers; unsubscribed Segment members remain visible and clearly labelled. JSON/CSV exports include every Segment contact, including unsubscribed status, regardless of UI search. **Filter `status=subscribed` before using an export as an active mailing list**, and still honour Resend suppressions. CSV formula cells remain escaped. Errors during any page fail the entire result, so partial lists are not reported as complete totals.

Compatibility fields `subscribedAt` and `source` now mean Resend contact creation date and `resend`; they are not original signup/consent dates or attribution. The UI labels this explicitly. The Contacts list API does not provide the legacy R2 consent date or an atomic full-list count; totals reflect the successfully fetched pages, and concurrent contact changes can affect a scan. This lightweight implementation buffers the full directory/exports and has a defensive 500-page limit. For very large lists or provider throttling, use Resend's dashboard export; no partial success is returned. The React client never receives the API key.

## Local development and verification

1. Run `npm install`; copy `.env.example` to `.env` and `.dev.vars.example` to `.dev.vars`. Keep both private.
2. For UI checks, use a separate development Turnstile widget restricted to `localhost` and the matching secret. Cloudflare's documented dummy keys can test pass/fail/duplicate challenges, but Siteverify's dummy hostname/action may not match this Worker's strict checks: use mocked tests for those cases rather than weakening validation. Never use dummy keys in production.
3. For any approved live development subscription checks, use an isolated Resend account/Segment and credentials, never production subscribers. Disable pre-existing Resend automations/webhooks that would send welcome emails on Contact creation. Creating contacts in an account with such automation could trigger third-party behaviour outside this code.
4. Run `npm run build`, then `npm run preview:cloudflare`. Open `http://localhost:8789/subscribe/` and `/admin/`. Astro's dev server alone has no API. For styling-only work start `npm run dev -- --background` and manage it with `npx astro dev status`, `npx astro dev logs`, `npx astro dev stop`. Rebuild for Wrangler.
5. `LOCAL_ADMIN=true` bypasses Access only for subscriber admin routes on loopback, not CMS or deployed hosts. Test deployed admin protection separately with allowed and denied identities.

Run `npm run verify` for mocked endpoint/CMS tests, Astro checks and the production static build. For browser verification, install the optional Playwright tooling as described at the top of `tests/subscribers.browser.mjs`, then run `npm run test:subscribers:browser`; it builds a disposable fixture and mocks the challenge script and submission responses, including native fallback. No test makes live Turnstile or Resend calls. The subscriber tests cover accepted/rejected challenges, expired/reused tokens, configuration, provider authentication/validation/rate-limit/network/timeout errors, duplicate/unsubscribed contacts, pagination, exports, Access protection, log privacy and migration consent. Failure scenarios do not need real emails or live contacts. After separately approving configuration and testing, check both public forms, keyboard/mobile feedback, no duplicate submit, expired-token reset, admin status/counts, both export formats and blocked unauthenticated endpoints. Do not deploy or create real subscriptions merely to run automated checks.

## One-time R2 migration

Removing an R2 binding does not delete its bucket or objects. This change removes the `SUBSCRIBERS` application binding and all runtime R2 subscriber reads/writes; it never deletes data. The existing buckets `actypaa-subscribers` and `actypaa-subscribers-preview` must be preserved until migration is verified.

1. **Before cutover**, obtain an authenticated JSON export from the old deployed `/api/admin/export?format=json`. It already reads every `subscribers/<uuid>.json` page. Save it as a private `records.json` outside the repository, alongside a read-only R2 backup/inventory. If the old deployment is unavailable, use Cloudflare's authenticated R2 console or S3-compatible read-only tooling to list all `subscribers/` objects and combine their JSON records into the same array. Confirm object counts and account for malformed/missing objects. Do not enable public bucket access. No data is fetched or imported automatically by this PR.
2. Arrange a short signup pause during the final snapshot/cutover or collect and reconcile a final delta. Keep the old implementation available for export until completeness is checked. Never restore old R2 writes after cutover as an automatic fallback.
3. Legacy records contain no explicit consent field. Review the deployed form, collection period, audit evidence and removal requests before deciding which records have valid explicit consent. Create a separate private `consent-ids.json` array of approved record IDs, for example `["reviewed-record-id"]`. Keep the evidence and original UTC dates with the backup. **Do not approve every ID solely because the record exists.** Records without established consent are skipped. Include any known opt-outs in the input with `unsubscribed: true`, `status: "unsubscribed"`, or `consent: false`; one opt-out blocks the entire normalized-email group. Review any external suppression/removal list before approving IDs.
4. Run the dry run (no credentials or network needed):

```sh
node scripts/migrate-subscribers.mjs /private/records.json /private/consent-ids.json
```

5. Only after migration is approved, supply `RESEND_API_KEY` and `RESEND_SEGMENT_ID` through the process environment or a private Node environment file outside the repository, then explicitly apply:

```sh
node --env-file=/private/migration.env scripts/migrate-subscribers.mjs /private/records.json /private/consent-ids.json --apply
```

The script trims/lowercases email, consolidates duplicates, validates names/emails/dates, skips unapproved/opted-out groups and checks Resend's existing status before membership. It never opts an unsubscribed contact back in, patches preferences, sends email, deletes R2 or runs at build/deploy/startup. It emits aggregate counts only. Apply stops on the first failed/ambiguous provider operation; investigate and safely rerun the same input. Existing contacts and Segment membership are reused. Counts on reruns can differ from the initial run because Contacts already exist. A pause between contacts limits migration traffic; other team traffic can still cause throttling.

6. Reconcile the private normalized eligible-email set against the **complete** Resend Segment export. Account for duplicates, invalid/unapproved records and existing unsubscribe exclusions separately; do not compare raw R2 count to active subscriber count. Verify names, statuses, Segment membership, JSON and CSV exports, Access protection and both forms. A migration that stopped with an error is incomplete; rerun after review. Preserve original timestamps and consent evidence in the private archive; Resend creation time is not historical consent time.
7. Keep the R2 backup and buckets through the agreed retention/rollback period. After an organiser explicitly confirms completeness and retention requirements, manually retire the old buckets in Cloudflare's R2 dashboard. Do not delete them merely because the binding is gone. This PR performs no deployment, migration apply, subscription or bucket deletion.

References: [Turnstile Siteverify](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/), [widget rendering](https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/), [Contacts create](https://resend.com/docs/api-reference/contacts/create-contact), [retrieve](https://resend.com/docs/api-reference/contacts/get-contact), [list](https://resend.com/docs/api-reference/contacts/list-contacts), [Segment membership](https://resend.com/docs/api-reference/contacts/add-contact-to-segment), [pagination](https://resend.com/docs/api-reference/pagination), [usage limits](https://resend.com/docs/api-reference/rate-limit).
