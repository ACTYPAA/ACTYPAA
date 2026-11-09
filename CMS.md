# ACTYPAA content administration

The React application at `/admin/` contains Dashboard, Subscribers, Events and Fundraising. Future sections are labelled and inactive. Subscriber storage and exports still use the existing R2 APIs. Content operations use the standalone Worker and GitHub Contents API; no content is stored in R2. Astro remains static and the public collection schemas and draft filtering are unchanged.

## Setup before enabling content editing

1. Create a GitHub App with **Repository contents: Read and write** and the automatically granted Metadata permission. Install it on **only the ACTYPAA repository**. No user OAuth, webhooks or browser GitHub credentials are needed.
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

4. Keep the existing Access application covering `/admin`, `/admin/*`, `/api/admin` and `/api/admin/*` on each enabled hostname. Use its existing audience and restrict the Access policy to committee identities. No new Access application or audience is required. The CMS additionally verifies signed JWTs, issuer, audience, required expiry/issued-at/subject claims and `CMS_ADMIN_EMAILS` on every content API request. Missing configuration fails closed. `LOCAL_ADMIN` **never bypasses CMS authentication**, even on localhost; it retains its existing subscriber-only development behavior.
5. Confirm the branch's protection rules permit installation commits, and the existing Cloudflare Git integration watches `GITHUB_BRANCH`. This repository contains no GitHub Actions deployment workflow; the external Cloudflare build configuration could not be verified from source. No automatic deployment wiring was changed.
6. After configuring credentials, verify with an authorised committee account and a denied account on the real Access-protected hostname. Use an isolated repository/branch and staging Cloudflare deployment for the first real create/edit/delete check. This implementation has not made live GitHub commits or deployments.

Keep `run_worker_first = true` and do not host admin assets separately from the Worker. Existing `workers_dev` and preview URL settings were preserved; without a valid Access JWT the Worker rejects admin requests there too. No Cloudflare console settings were changed.

## API

For each `collection` (`events` or `fundraising`):

| Method | Route | JSON body / result |
| --- | --- | --- |
| GET | `/api/admin/content/:collection` | `{ items: [...] }` |
| GET | `/api/admin/content/:collection/:id` | `{ item: ... }` |
| POST | `/api/admin/content/:collection` | `{ id, metadata, body }`, returns `{ item }` with 201 |
| PUT | `/api/admin/content/:collection/:id` | `{ sha, metadata, body }`, returns `{ item }` |
| DELETE | `/api/admin/content/:collection/:id` | `{ sha }`, returns `{ ok: true }` |

An item contains `id`, `sha`, `metadata` and the Markdown `body`. Metadata uses the exact collection field names: common `title`, `description`, `image`, `published`, `draft`; event `date`, `endDate`, `location`, `registrationUrl`; fundraising `target`, `contributionUrl`. The CMS adds bounds and safety validation to that contract. Omitted optional fields remain omitted. Dates accept valid ISO calendar dates or timestamps; the initial editor exposes calendar dates, preserving existing timestamps until a date field is changed.

Mutations require same-origin `Origin` and `application/json`; bodies are bounded to 120,000 bytes while streaming. Unknown fields are rejected. IDs are lowercase ASCII words separated by hyphens, at most 100 characters. The Worker constructs the path from an allowlisted collection and validated ID; clients cannot supply repository paths. Existing IDs cannot be renamed in the editor. GitHub SHA checks prevent overwriting changed files and duplicate creates produce conflicts. Conflict messages retain form edits; copy changes before refreshing/reopening the latest version. Each mutation creates one descriptive Git commit. App installation tokens are requested for the configured repository only and never reach the browser.

Responses use `no-store` and return `{ error, fields? }` on failure: 400 validation, 401 unauthenticated, 403 denied identity/origin, 404 missing path/content, 409 conflict/duplicate, 413 request too large, 429 GitHub rate limit, 502 GitHub backend/permissions or unsupported file, 503 missing App configuration. Unsupported methods return 405. Unexpected failures return a generic 500. No secrets or raw upstream error responses are returned or logged.

## Editing and publication

Use **Create new**, fill in the metadata, and generate a web address from the title. **Save draft** always commits `draft: true`; **Publish** commits `draft: false`. A public post saved as a draft remains public until the next successful deployment removes it. A successful commit reports GitHub state, not deployment completion. If the deployment fails, the existing public build remains served. GitHub remains the recovery/history source.

The editor uses a Markdown textarea and `react-markdown` preview with public prose CSS. It supports headings, emphasis, lists, images and links. No rich-text editor is installed; this keeps the initial UI and serialization small and predictable. React escapes rendered text; preview raw HTML is disabled. Server-side Markdown AST validation rejects raw HTML and unsafe link/image/reference destinations before commits, protecting Astro's public Markdown renderer. Existing HTML documents must be corrected in the repository before the CMS will edit them. Remote media is referenced by URL; no uploads are implemented.

The UI warns before leaving unsaved edits, confirms deletion, retains failed edits, and exposes labelled controls, focus styles, status/error announcements and responsive layouts. Only explicitly saving changes writes to GitHub.

## Implementation inventory

Created:

- `src/components/admin/AdminApp.tsx`: reusable navigation/shell and dashboard.
- `src/components/admin/ContentAdmin.tsx`: shared collection list, editor and preview.
- `src/lib/content.js`: Zod request contracts, slug generation and Markdown safety checks.
- `worker/cms/documents.js`: YAML/frontmatter parsing and serialization.
- `worker/cms/github.js`: JSDoc-typed `ContentProvider` interface, GitHub App provider and upstream errors.
- `worker/cms/api.js`: shared routing, bounded request reads and validation.
- `tests/content.test.mjs`: focused CMS/auth/provider tests.
- `CMS.md`: configuration and operation guide.

Modified: admin Astro entry point, SubscriberAdmin (navigation moved into shared shell), admin CSS, Worker dispatcher/auth verification, package manifests, `.dev.vars.example`, and README links. No public pages, collection schemas, content files, R2 bindings or deployment configuration changed.

Direct dependencies added: `zod`, `yaml`, `react-markdown`, `mdast-util-from-markdown`. Existing `jose` handles Access verification and GitHub App JWT signing.

## Validation and limitations

Run `npm test`, `npm run check`, `npm run build`, and `npx wrangler deploy --dry-run`. Tests cover existing document round trips, slug/path safety, validation, safe Markdown, create/update/delete through a test-only provider, duplicate and stale SHA conflicts, CSRF, request limits, missing configuration, upstream status mapping, real RSA-signed JWT claim enforcement and GitHub App signing/token scope using intercepted transport. Existing subscriber tests still cover registration, storage, pagination, exports and unauthorised requests. Draft-filter assertions cover both public indexes and individual routes; the static production build validates current content against Astro's authoritative schemas. An additional local build check temporarily created CMS-generated published/draft fixtures in both collections, verified schema acceptance and published routes/listings, verified drafts were absent from both routes and indexes, removed the fixtures, and rebuilt the real site.

Chromium checks against the production build used browser-only intercepted API responses to verify edit, draft, publish, slug generation, preview, unsaved navigation confirmation, focus/Tab behavior, and no page overflow at 1280px and 390px. The browser check also verified Fundraising creation/deletion and the existing Subscribers empty state and export link. No production mock API exists. Actual GitHub writes and end-to-end Cloudflare Access login were **not** tested without configured credentials.

This is intended for a small committee content directory. Listing reads individual files through GitHub, has no pagination, and is subject to Worker subrequest and GitHub rate limits. The Contents API directory limit is 1,000 entries; large directories require a paginated/tree-based provider. Only flat `.md` filenames are supported by the editor. Unsupported metadata/HTML/filenames report errors rather than silently stripping data. There is no media upload, rich-text editor, deployment-status monitor, scheduling, recovery UI, programme editor or settings editor. Published means `draft: false`, not that a deployment has completed; publication dates do not schedule posts.
