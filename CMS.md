# ACTYPAA content administration

The React application at `/admin/` contains Dashboard, Subscribers, Events and Fundraising. Future sections are labelled and inactive. Subscriber storage and exports still use the existing R2 APIs. Content operations use the standalone Worker and GitHub Contents API; no content is stored in R2. Astro remains static and the public collection schemas and draft filtering are unchanged.

## Setup before enabling content editing

1. Create a GitHub App with **Repository contents: Read and write** and the automatically granted Metadata permission. Install it on **only the ACTYPAA repository**. No user OAuth, webhooks or browser GitHub credentials are needed. Optional build-check progress requires **Checks: Read**; grant that separately before configuring `GITHUB_DEPLOYMENT_CHECK`. Content writes continue to use the original contents-only token even if tracking permissions fail.
2. Generate the App private key. The Worker expects PEM **PKCS#8**, with `BEGIN PRIVATE KEY`. If GitHub supplies PKCS#1 (`BEGIN RSA PRIVATE KEY`), convert it locally with `openssl pkcs8 -topk8 -nocrypt -in app-private-key.pem -out app-private-key.pkcs8.pem`. Store key files outside the repository and never commit them.
3. Set the following Worker configuration. Use Cloudflare encrypted secrets (for example `npx wrangler secret put GITHUB_PRIVATE_KEY`) for the private key. The other entries may be Worker variables or encrypted secrets. Enter secrets interactively, never as command-line values.

| Variable | Value |
| --- | --- |
| `GITHUB_APP_ID` | Numeric App ID as a string |
| `GITHUB_INSTALLATION_ID` | Installation ID as a string |
| `GITHUB_PRIVATE_KEY` | PKCS#8 PEM, real newlines or literal `\n` escapes |
| `GITHUB_OWNER` | Repository owner |
| `GITHUB_REPO` | Repository name, without `.git` |
| `GITHUB_BRANCH` | Explicit branch tracked by the existing production build |
| `CMS_ADMIN_EMAILS` | Comma-separated, exact committee email identities, case insensitive |
| `ACCESS_TEAM_DOMAIN` | Existing bare Access team hostname |
| `ACCESS_AUD` | Existing Access application's audience |
| `GITHUB_DEPLOYMENT_CHECK` | Optional exact production GitHub check-run name; requires App Checks: Read |
| `SITE_COMMIT_SHA` | Optional build-only fallback for other CI providers; do not set a fixed runtime value |

4. Keep the existing Access application covering `/admin`, `/admin/*`, `/api/admin` and `/api/admin/*` on each enabled hostname. Use its existing audience and restrict the Access policy to committee identities. No new Access application or audience is required. The CMS additionally verifies signed JWTs, issuer, audience, required expiry/issued-at/subject claims and `CMS_ADMIN_EMAILS` on every content API request. Missing configuration fails closed. `LOCAL_ADMIN` **never bypasses CMS authentication**, even on localhost; it retains its existing subscriber-only development behavior.
5. Confirm the branch's protection rules permit installation commits, and the existing Cloudflare Git integration watches `GITHUB_BRANCH`. This repository contains no GitHub Actions deployment workflow; the external Cloudflare build configuration could not be verified from source. No automatic deployment wiring was changed.
6. After configuring credentials, verify with an authorised committee account and a denied account on the real Access-protected hostname. Use an isolated repository/branch and staging Cloudflare deployment for the first real create/edit/delete check. The current polish work has not made live GitHub commits or deployments.

Keep `run_worker_first = true` and do not host admin assets separately from the Worker. Existing `workers_dev` and preview URL settings were preserved; without a valid Access JWT the Worker rejects admin requests there too. No Cloudflare console settings were changed.

## API

For each `collection` (`events` or `fundraising`):

| Method | Route | JSON body / result |
| --- | --- | --- |
| GET | `/api/admin/content/:collection` | `{ items: [...] }` |
| GET | `/api/admin/content/:collection/:id` | `{ item: ... }` |
| POST | `/api/admin/content/:collection` | `{ id, metadata, body }`, returns `{ item }` with 201 |
| PUT | `/api/admin/content/:collection/:id` | `{ sha, metadata, body }`, returns `{ item }` |
| DELETE | `/api/admin/content/:collection/:id` | `{ sha }`, returns `{ ok: true, commitSha }` |
| GET | `/api/admin/content/summary` | Collection statistics (with partial errors), recent content commits and current asset revision |
| GET | `/api/admin/content/deployment?sha=<commit>` | State and explanation for the exact commit SHA |

An item contains `id`, `sha`, `metadata` and the Markdown `body`. Successful saves also return `commitSha`, which identifies the Git commit separately from the file/blob `sha`. Listing responses include `warnings` for skipped malformed documents. Metadata uses the exact collection field names: common `title`, `description`, `image`, `published`, `draft`; event `date`, `endDate`, `location`, `registrationUrl`; fundraising `target`, `contributionUrl`. The CMS adds bounds and safety validation to that contract. Omitted optional fields remain omitted. Dates accept valid ISO calendar dates or timestamps; the initial editor exposes calendar dates, preserving existing timestamps until a date field is changed.

Mutations require same-origin `Origin` and `application/json`; bodies are bounded to 120,000 bytes while streaming. Unknown fields are rejected. IDs are lowercase ASCII words separated by hyphens, at most 100 characters. The Worker constructs the path from an allowlisted collection and validated ID; clients cannot supply repository paths. Existing IDs cannot be renamed in the editor. GitHub SHA checks prevent overwriting changed files and duplicate creates produce conflicts. Conflict messages retain form edits and pause saving. Use **Copy local changes** to copy all metadata and body (with a selectable-text fallback), then **Load latest repository version** after confirmation. For duplicate new addresses, either load the existing post or choose another address. Ambiguous network/write responses use the same review flow; the client and server never blindly retry mutations. Each mutation creates one descriptive Git commit. App installation tokens are requested for the configured repository only and never reach the browser.

Responses use `no-store` and return `{ error, fields?, code?, retryAfter? }` on failure. Rate limits include a bounded `Retry-After` header and pause client mutations until that time. Status codes: 400 validation, 401 unauthenticated, 403 denied identity/origin, 404 missing path/content, 409 conflict/duplicate, 413 request too large, 429 GitHub rate limit, 502 GitHub backend/permissions or unsupported file, 503 missing App configuration. Unsupported methods return 405. Unexpected failures return a generic 500. No secrets or raw upstream error responses are returned or logged.

## Editing and publication

Use **Create new**, fill in the metadata, and generate a web address from the title. **Save draft** always commits `draft: true`; **Publish** commits `draft: false`. A public post saved as a draft remains public until the next successful deployment removes it. A successful commit reports GitHub state, not deployment completion. If the deployment fails, the existing public build remains served. GitHub remains the recovery/history source.

The editor uses a Markdown textarea with an accessible formatting button group (bold, italic, headings, lists, quotes and links) and `react-markdown` preview with public prose CSS. Buttons preserve the selection and return focus to the editor. Image/date/target metadata is included in the preview; URL restrictions match server validation. It supports headings, emphasis, lists, images and links. No rich-text editor is installed; this keeps the initial UI and serialization small and predictable. React escapes rendered text; preview raw HTML is disabled. Server-side Markdown AST validation rejects raw HTML and unsafe link/image/reference destinations before commits, protecting Astro's public Markdown renderer. Existing HTML documents must be corrected in the repository before the CMS will edit them. Remote media is referenced by URL; no uploads are implemented.

The UI warns before leaving unsaved edits or active operations, including sign-out; confirms publishing, unpublishing a published post, and deletion; retains failed edits; and exposes labelled controls, field-level validation, focus styles, status/error announcements and responsive layouts. A synchronous submission lock prevents double-click/Enter duplicate requests. Only explicitly saving changes writes to GitHub.

## Local recovery

Unsaved changes are stored in browser `localStorage`, separately for Events and Fundraising, with the original file SHA and editor baseline. Reopening the section offers **Restore local changes** or **Discard local copy**. Other editing is paused until that choice so another post cannot overwrite the pending recovery copy. Saving successfully or explicitly discarding clears it. Leaving an editor retains its recovery copy; restoring never automatically commits. A copy older than 30 days expires when the section is opened. Only one pending editor per collection is retained; this is device/origin-specific and not a multi-tab backup system.

Storage quota/availability failures show a warning and keep the editor usable. Copy changes before leaving if local storage is unavailable. Local copies remain on the device after signing out; on shared devices, discard them explicitly or clear site storage. No credentials or subscriber records are written to local recovery.

## Commit and deployment tracking

The UI distinguishes unsaved local changes, saved commits, pending builds, build success awaiting live verification, confirmed live revisions, unavailable tracking and explicit failures. It never equates a successful Contents API mutation or a green build check with a live deployment.

`/build-info.json` is a tiny static artifact generated with the rest of the public assets. It contains only the full commit SHA from `WORKERS_CI_COMMIT_SHA` (Workers Builds), `CF_PAGES_COMMIT_SHA` (Pages), or `SITE_COMMIT_SHA` (other trusted build systems), in that priority order. It has no secret data. Local builds without CI variables emit `null`, rather than falsely describing uncommitted work as a clean Git revision. No build or deployment command was changed. The Worker reads this artifact via its current `ASSETS` binding and confirms **Live deployment verified** only when its revision exactly equals the saved commit. This checks the hostname/version serving the admin request, not some other production hostname.

For progress/failure information before the new assets are live, configure `GITHUB_DEPLOYMENT_CHECK` to the exact name of the production Cloudflare deployment check in GitHub and grant the App **Checks: Read**. A separate installation token scoped only to Checks read is requested for this API; publishing retains the existing contents-only token. Check runs are matched to both name and `head_sha`. No Cloudflare API token or extra backend is required. A successful check reports **Build succeeded · live verification pending**; failed/cancelled/timed-out checks report failure while preserving the saved commit. Without this optional configuration, live SHA verification still works and intermediate progress is reported as unverified.

Polling runs every 15 seconds for at most 20 completed status requests, pauses requests while the tab is hidden, stops on verified success/failure or request error, and offers manual refresh. Navigate to Dashboard to see recent commits and check the latest one after returning to admin. If a later revision supersedes the saved commit before it is observed live, the CMS displays the different current revision rather than guessing that the earlier content is still live. It does not infer ancestry or inspect Cloudflare account settings.

Workers Builds supplies the build SHA automatically; see [Cloudflare build configuration](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/). Check-run matching uses GitHub's [Checks API](https://docs.github.com/en/rest/checks/runs#list-check-runs-for-a-git-reference).

## Implementation inventory

Created:

- `src/components/admin/AdminApp.tsx`: reusable navigation/shell and dashboard.
- `src/components/admin/ContentAdmin.tsx`: shared collection list, editor and preview.
- `src/lib/content.js`: Zod request contracts, slug generation and Markdown safety checks.
- `worker/cms/documents.js`: YAML/frontmatter parsing and serialization.
- `worker/cms/github.js`: JSDoc-typed `ContentProvider` interface, GitHub App provider and upstream errors.
- `worker/cms/api.js`: shared routing, bounded request reads and validation.
- `tests/content.test.mjs`: focused CMS/auth/provider tests.
- `tests/cms-polish.test.mjs`: recovery, formatting, deployment, resilience, caching and summary tests.
- `src/components/admin/api.ts`: shared browser requests and typed API errors.
- `src/components/admin/Dashboard.tsx`: collection counts, recent content commits and website revision.
- `src/components/admin/DeploymentStatus.tsx`: bounded, visibility-aware deployment polling.
- `src/lib/editor.js`: testable Markdown formatting and local recovery helpers.
- `src/pages/build-info.json.ts`: static CI revision artifact.
- `CMS.md`: configuration and operation guide.

Modified: admin Astro entry point, SubscriberAdmin (navigation moved into shared shell), admin CSS, Worker dispatcher/auth verification, package manifests, `.dev.vars.example`, and README links. Collection schemas, content files, R2 bindings and deployment configuration are preserved. Public prose styling now constrains images and scrolling code blocks on small screens.

Initial implementation added `zod`, `yaml`, `react-markdown`, `mdast-util-from-markdown`. This polish adds **no dependencies**. Existing `jose` handles Access verification and GitHub App JWT signing.

## Validation and limitations

Run `npm test`, `npm run check`, and `npm run build`. There are 28 focused Node tests across the subscriber, initial CMS and polish test files. A local Worker bundle can be checked with `npx wrangler deploy --dry-run` (never run an actual deploy during testing). Tests cover existing document round trips, slug/path safety, validation, safe Markdown, create/update/delete through a test-only provider, duplicate and stale SHA conflicts, CSRF, request limits, missing configuration, upstream status mapping, real RSA-signed JWT claim enforcement and GitHub App signing/token scope using intercepted transport. Existing subscriber tests still cover registration, storage, pagination, exports and unauthorised requests. Draft-filter assertions cover both public indexes and individual routes; the static production build validates current content against Astro's authoritative schemas. An additional local build check temporarily created CMS-generated published/draft fixtures in both collections, verified schema acceptance and published routes/listings, verified drafts were absent from both routes and indexes, removed the fixtures, and rebuilt the real site.

Chromium checks against the production build used browser-only intercepted API responses to verify edit, draft, publish, slug generation, preview, unsaved navigation confirmation, focus/Tab behavior, and no page overflow at 1280px and 390px. The browser check also verified Fundraising creation/deletion and the existing Subscribers empty state and export link. No production mock API exists. The polish browser pass additionally covered Dashboard statistics, listing warnings, recovery after page reload without network writes, sign-out cancellation, formatting focus, conflict copy/reload, duplicate-submission prevention, field validation, storage quota failure, Fundraising saves, and commit-specific pending/failure/live states at 1920px, 1280px and 390px. Public prose was checked on mobile with wide image and code-block fixtures. Build verification with a synthetic CI SHA confirmed the static marker, then a normal build restored the local marker to null. Actual GitHub writes and end-to-end Cloudflare Access login were **not** exercised during this work.

This is intended for a small committee content directory. Listing reads at most four documents concurrently and reuses up to 100 parsed documents only when fresh directory blob SHAs match; explicit reads always fetch the current repository version. Installation tokens are cached per Worker environment with a one-minute expiry margin and content token creation is single-flight. GitHub requests time out after 10 seconds. Only transient network/502/503/504 **reads** retry once. No mutation is retried automatically, including an ambiguous response. Malformed files produce per-list warnings and remain untouched; infrastructure/rate-limit failures stay visible rather than silently returning an empty collection.

Listings have no pagination and remain subject to Worker subrequest and GitHub rate limits. The Contents API directory limit is 1,000 entries; large directories require a paginated/tree-based provider. Dashboard counts exclude invalid files and indicate collection failures. Only flat `.md` filenames are supported. There is no media upload, rich-text editor, scheduled publication, recovery across devices, multi-tab merging, programme editor or settings editor. Publication dates do not schedule posts. Deployment tracking observes the current asset revision and an optional configured GitHub check, not the entire Cloudflare rollout; exact live verification cannot be confirmed for an older superseded SHA. No permissions, secrets or Cloudflare console settings were changed by this implementation.
