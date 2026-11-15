# ACTYPAA content administration

The React application at `/admin/` contains Dashboard, Subscribers, Events, Fundraising and Media Library. Convention Programme and Site Settings remain inactive. Subscriber storage and exports still use the existing R2 APIs. Content operations use the standalone Worker and GitHub Contents API; no content is stored in R2. Astro remains static; draft filtering and existing fields are unchanged. Both collections now accept optional `imageAlt` text for featured images.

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

An item contains `id`, `sha`, `metadata` and the Markdown `body`. Successful saves also return `commitSha`, which identifies the Git commit separately from the file/blob `sha`. Listing responses include `warnings` for skipped malformed documents. Metadata uses the exact collection field names: common `title`, `description`, `image`, optional `imageAlt`, `published`, `draft`; event `date`, `endDate`, `location`, `registrationUrl`; fundraising `target`, `contributionUrl`. The CMS adds bounds and safety validation to that contract. Omitted optional fields remain omitted. Dates accept valid ISO calendar dates or timestamps; the initial editor exposes calendar dates, preserving existing timestamps until a date field is changed.

Mutations require same-origin `Origin` and `application/json`; bodies are bounded to 120,000 bytes while streaming. Unknown fields are rejected. IDs are lowercase ASCII words separated by hyphens, at most 100 characters. The Worker constructs the path from an allowlisted collection and validated ID; clients cannot supply repository paths. Existing IDs cannot be renamed in the editor. GitHub SHA checks prevent overwriting changed files and duplicate creates produce conflicts. Conflict messages retain form edits and pause saving. Use **Copy local changes** to copy all metadata and body (with a selectable-text fallback), then **Load latest repository version** after confirmation. For duplicate new addresses, either load the existing post or choose another address. Ambiguous network/write responses use the same review flow; the client and server never blindly retry mutations. Each mutation creates one descriptive Git commit. App installation tokens are requested for the configured repository only and never reach the browser.

Responses use `no-store` and return `{ error, fields?, code?, retryAfter? }` on failure. Rate limits include a bounded `Retry-After` header and pause client mutations until that time. Status codes: 400 validation, 401 unauthenticated, 403 denied identity/origin, 404 missing path/content, 409 conflict/duplicate, 413 request too large, 429 GitHub rate limit, 502 GitHub backend/permissions or unsupported file, 503 missing App configuration. Unsupported methods return 405. Unexpected failures return a generic 500. No secrets or raw upstream error responses are returned or logged.

## Editing and publication

Use **Create new**, fill in the metadata, and generate a web address from the title. **Save draft** always commits `draft: true`; **Publish** commits `draft: false`. A public post saved as a draft remains public until the next successful deployment removes it. A successful commit reports GitHub state, not deployment completion. If the deployment fails, the existing public build remains served. GitHub remains the recovery/history source.

The editor uses a Markdown textarea with an accessible formatting button group (bold, italic, headings, lists, quotes and links) and `react-markdown` preview with public prose CSS. Buttons preserve the selection and return focus to the editor. Image/date/target metadata is included in the preview; URL restrictions match server validation. It supports headings, emphasis, lists, images and links. No rich-text editor is installed; this keeps the initial UI and serialization small and predictable. React escapes rendered text; preview raw HTML is disabled. Server-side Markdown AST validation rejects raw HTML and unsafe link/image/reference destinations before commits, protecting Astro's public Markdown renderer. Existing HTML documents must be corrected in the repository before the CMS will edit them. Remote media can still be referenced by URL. The Media Library manages repository-backed uploads and provides a reusable picker for both editors.

The UI warns before leaving unsaved edits or active operations, including sign-out; confirms publishing, unpublishing a published post, and deletion; retains failed edits; and exposes labelled controls, field-level validation, focus styles, status/error announcements and responsive layouts. A synchronous submission lock prevents double-click/Enter duplicate requests. Only explicitly saving changes writes to GitHub.

## Local recovery

Unsaved changes are stored in browser `localStorage`, separately for Events and Fundraising, with the original file SHA and editor baseline. Reopening the section offers **Restore local changes** or **Discard local copy**. Other editing is paused until that choice so another post cannot overwrite the pending recovery copy. Saving successfully or explicitly discarding clears it. Leaving an editor retains its recovery copy; restoring never automatically commits. A copy older than 30 days expires when the section is opened. Only one pending editor per collection is retained; this is device/origin-specific and not a multi-tab backup system.

Storage quota/availability failures show a warning and keep the editor usable. Copy changes before leaving if local storage is unavailable. Local copies remain on the device after signing out; on shared devices, discard them explicitly or clear site storage. No credentials or subscriber records are written to local recovery.

## Commit and deployment tracking

The UI distinguishes unsaved local changes, saved commits, pending builds, build success awaiting live verification, confirmed live revisions, unavailable tracking and explicit failures. It never equates a successful Contents API mutation or a green build check with a live deployment.

`/build-info.json` is a tiny static artifact generated with the rest of the public assets. It contains only the full commit SHA from `WORKERS_CI_COMMIT_SHA` (Workers Builds), `CF_PAGES_COMMIT_SHA` (Pages), or `SITE_COMMIT_SHA` (other trusted build systems), in that priority order. It has no secret data. Local builds without CI variables emit `null`, rather than falsely describing uncommitted work as a clean Git revision. No build or deployment command was changed. The Worker reads this artifact via its current `ASSETS` binding and confirms **Live deployment verified** when its revision equals the saved commit or GitHub confirms that the live revision includes it. This checks the hostname/version serving the admin request, not some other production hostname.

For progress/failure information before the new assets are live, configure `GITHUB_DEPLOYMENT_CHECK` to the exact name of the production Cloudflare deployment check in GitHub and grant the App **Checks: Read**. A separate installation token scoped only to Checks read is requested for this API; publishing retains the existing contents-only token. Check runs are matched to both name and `head_sha`. No Cloudflare API token or extra backend is required. A successful check reports **Build succeeded · live verification pending**; failed/cancelled/timed-out checks report failure while preserving the saved commit. Without this optional configuration, live SHA verification still works and intermediate progress is reported as unverified.

Polling runs every 15 seconds for at most 20 completed status requests, pauses requests while the tab is hidden, stops on verified success/failure or request error, and offers manual refresh. Navigate to Dashboard to see recent commits and check the latest one after returning to admin. When the saved and live SHAs differ, the Worker calls GitHub's compare API with **saved as base, live as head** (`/compare/{savedSha}...{liveSha}?per_page=1`). `identical` and `ahead` verify deployment; `behind` means deployment is pending; `diverged` remains unverified. The UI names the newer live revision and explains that it includes the saved commit. Ancestry establishes inclusion in build history, not that later edits have left every content field unchanged.

Exact SHA matches require no GitHub request. Known comparison statuses are cached for at most 100 immutable full-SHA pairs per warm provider, with concurrent lookups shared; failures and unknown responses are never cached. A changed live SHA gets a fresh lookup. Comparison errors/missing data return an unverified result with a safe explanation and retain optional check-run progress/failures. For `behind` or `diverged`, checks supplement the ancestry state through `checkState` and the message; failed checks also appear as an alert. A green check alone never verifies deployment. Rate-limited comparisons skip extra check requests on that poll. No Cloudflare account settings are inspected.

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

Modified: admin Astro entry point, SubscriberAdmin (navigation moved into shared shell), admin CSS, Worker dispatcher/auth verification, package manifests, `.dev.vars.example`, and README links. Existing collection fields, content files, R2 bindings and deployment configuration are preserved. An optional `imageAlt` schema field and public featured-image rendering support descriptive alt text without migrating existing posts. Public prose styling now constrains images and scrolling code blocks on small screens.

Initial implementation added `zod`, `yaml`, `react-markdown`, `mdast-util-from-markdown`. The earlier polish added no dependencies. The Media Library adds `@cf-wasm/photon` (plus its `@cf-wasm/internals` dependency) only to the Worker for real pixel decoding. Browser optimisation uses built-in canvas APIs. Existing `jose` handles Access verification and GitHub App JWT signing.

## Validation and limitations

Run `npm test`, `npm run check`, and `npm run build`. There are 62 focused Node tests across subscriber, initial CMS, polish and media test files. A local Worker bundle can be checked with `npx wrangler deploy --dry-run` (never run an actual deploy during testing). Tests cover existing document round trips, slug/path safety, validation, safe Markdown, create/update/delete through a test-only provider, duplicate and stale SHA conflicts, CSRF, request limits, missing configuration, upstream status mapping, real RSA-signed JWT claim enforcement and GitHub App signing/token scope using intercepted transport. Existing subscriber tests still cover registration, storage, pagination, exports and unauthorised requests. Draft-filter assertions cover both public indexes and individual routes; the static production build validates current content against Astro's authoritative schemas. An additional local build check temporarily created CMS-generated published/draft fixtures in both collections, verified schema acceptance and published routes/listings, verified drafts were absent from both routes and indexes, removed the fixtures, and rebuilt the real site.

Chromium checks against the production build used browser-only intercepted API responses to verify edit, draft, publish, slug generation, preview, unsaved navigation confirmation, focus/Tab behavior, and no page overflow at 1280px and 390px. The browser check also verified Fundraising creation/deletion and the existing Subscribers empty state and export link. No production mock API exists. The polish browser pass additionally covered Dashboard statistics, listing warnings, recovery after page reload without network writes, sign-out cancellation, formatting focus, conflict copy/reload, duplicate-submission prevention, field validation, storage quota failure, Fundraising saves, and commit-specific pending/failure/live states at 1920px, 1280px and 390px. Public prose was checked on mobile with wide image and code-block fixtures. Build verification with a synthetic CI SHA confirmed the static marker, then a normal build restored the local marker to null. Actual GitHub writes and end-to-end Cloudflare Access login were **not** exercised during this work.

This is intended for a small committee content directory. Listing reads at most four documents concurrently and reuses up to 100 parsed documents only when fresh directory blob SHAs match; explicit reads always fetch the current repository version. Installation tokens are cached per Worker environment with a one-minute expiry margin and content token creation is single-flight. GitHub requests time out after 10 seconds. Only transient network/502/503/504 **reads** retry once. No mutation is retried automatically, including an ambiguous response. Malformed files produce per-list warnings and remain untouched; infrastructure/rate-limit failures stay visible rather than silently returning an empty collection.

Listings have no pagination and remain subject to Worker subrequest and GitHub rate limits. The Contents API directory limit is 1,000 entries; large directories require a paginated/tree-based provider. Dashboard counts exclude invalid files and indicate collection failures. Only flat `.md` filenames are supported. There is no rich-text editor, scheduled publication, recovery across devices, multi-tab merging, programme editor or settings editor. Publication dates do not schedule posts. Deployment tracking observes the current asset revision and an optional configured GitHub check, not the entire Cloudflare rollout; older saved commits are verified through ancestry when a newer live build contains them, while missing comparison data stays unverified. No permissions, secrets or Cloudflare console settings were changed by this implementation.


## Media Library

Committee members can use **Media Library** in admin, or **Choose or upload image** in Events/Fundraising. Pick an existing image or upload one without leaving the editor. The modal traps keyboard focus, supports Escape/close, and leaves unsaved post content intact. Featured images keep their `/uploads/...webp` URL in the existing `image` field and a per-post description in optional `imageAlt`. **Insert image from library** inserts an ordinary Markdown image with escaped alt text into the body. **Remove image** removes the featured selection, not the library file.

### Upload and manage artwork

1. Drop one JPEG, PNG or WebP file onto the upload area, or choose it with the file input.
2. Review the optimised preview, give it a useful image name, and write a default description. Uploading is an explicit action; selecting a source file does not commit anything.
3. **Upload image** shows transfer progress, followed by validation/commit status. Once committed, the image can immediately be previewed and selected through the protected API. Its public URL becomes available only after a successful site deployment. The existing commit-specific deployment indicator is reused.
4. Search filenames/descriptions and sort by filename or recorded upload date. The responsive grid and details panel show dimensions, size, format, upload time, descriptions and URL-copy controls.
5. **Save default description** updates the library default. Selecting an image can use different alt text for that post; updating a library default does not rewrite existing posts. Blank alt text is appropriate only for decorative images.

Uploads are individually named with a sanitised lowercase stem and a UUID. The client retains the UUID across retries of a pending upload, and the server derives and validates the final filename. A repeated filename is rejected; existing bytes are never overwritten. Renaming the pending image is supported before upload. Moving folders or renaming existing assets is deliberately excluded to keep saved URLs stable.

### Formats, optimisation and limits

| Limit | Policy |
| --- | --- |
| Source file | Static JPEG, PNG or WebP; maximum 12 MiB |
| Source dimensions | At most 8192px per side and 24 million pixels, checked before browser decoding |
| Stored file | WebP only; maximum 750 KiB |
| Stored dimensions | At most 2000px per side and 4 million pixels |
| Compression | Browser WebP quality 0.82 initially, then 0.74 with further proportional resizing if needed; no upscaling |
| Transparency | Canvas alpha preserved, verified by decoded-pixel tests |
| Metadata | Browser canvas removes source metadata; Worker strips ICCP, EXIF and XMP chunks before storage |
| Library | Maximum 200 managed images and 50 MiB of current image files |
| Reference scan | At most 150 Markdown files, 120,000 bytes each; larger/unsupported scans block deletion |

SVG, HTML, GIF, HEIC, AVIF, animated PNG/WebP and unsupported containers are rejected initially. File extensions and browser MIME claims are not trusted: browser source headers and actual decoding are checked; the server parses the entire WebP container, checks declared dimensions before decoding, decodes pixels independently, validates dimensions/pixel count, and stores only the metadata-stripped bytes. Trailing data, unsupported chunks and incomplete/undecodable pixel streams are rejected. Browser optimisation is a convenience, never the security boundary.

`@cf-wasm/photon` is used through its explicit workerd entrypoint for platform-compatible Rust/Wasm pixel validation. Its approximately 1.5 MiB Wasm binary is Worker-only and adds no image service or client encoder library. A header-only parser would be smaller but could not verify malformed compressed pixels. The decoder adapter frees Wasm image allocations on every successful decode; dimensions/file bounds apply before allocation. This uses the existing Worker, not another backend. Check that the deployment's Worker plan/CPU and subrequest limits accommodate image decoding and reference scans; large artwork can exceed the Free plan's small CPU allowance. No plan, limits or compatibility settings were changed automatically.

### Repository storage and concurrency

Images live under **`public/uploads/`**, published unchanged by Astro as `/uploads/<filename>.webp`. Default alt text, dimensions, sizes, format and timestamps live in **`public/uploads/_media.json`**, also versioned in Git. That metadata is public alongside the images; do not put private information in uploads or descriptions, even for draft posts.

Media operations compose the existing GitHub provider: the same GitHub App installation, repository, branch, native-fetch wrapper, bounded upstream timeouts and error handling are reused. No token/browser auth, R2 content storage or additional secrets are introduced. The App's existing **Repository contents: Read and write** permission covers the Git Data API used here; deployment Checks read remains optional and unchanged.

An upload creates a Git blob, then a tree containing **both** image and metadata changes, then one commit whose parent is the inspected branch head. A non-forced branch update publishes that commit. Description changes and deletions use the same atomic tree/commit workflow. Every write path is constructed from a fixed allowlist; no browser path or arbitrary tree node is accepted. The existing content publishing flow continues to use the Contents API. Detached blobs/commits may be created when a later branch update conflicts, but no partial media operation appears on the configured branch or triggers a deployment.

Description updates include the image blob SHA and loaded branch revision; a stale version requires refreshing the library. Concurrent branch changes reject the final fast-forward update rather than dropping someone else's content or metadata. Upload/delete commit SHAs are returned separately from blob SHAs for deployment tracking. Library files manually added without metadata show “Not recorded” values; re-upload them for fully managed details. Unsupported directory entries are reported as warnings and never rendered as executable content. Invalid `_media.json` blocks media changes until a maintainer repairs it.

### Deletion safety and interrupted operations

Deletion is confirmed in the UI, then the Worker scans Events and Fundraising at the **same exact repository commit** used as the deletion's parent. Drafts, published files, nested Markdown, image metadata, inline images, reference definitions, encoded/absolute URLs and malformed frontmatter are included. Reference matching is conservative and may also block deletion when the filename is mentioned in prose. Matches identify the post title, collection and draft status where readable. No force-delete option is exposed. If the repository moves during the scan/write, the final non-forced update fails safely. Unreadable files, truncated trees and scan limits fail closed.

The scan does not inspect templates, programme JSON, external sites, unpublished browser buffers or older public deployments. Never use this limited library as a general file deleter for manually maintained site assets. Saving a content post rechecks referenced local library images and rejects known deleted selections, but this does not lock the separate Contents API transaction against a deletion racing immediately after that check. A maintainer should review any unusual concurrent editing/deletion scenario. Removing a reference from a saved post and deleting its image can occur before the reference-removal deployment finishes; the next successful build reflects the current repository together, while the existing public asset build remains intact until then.

A synchronous lock prevents duplicate UI submissions. Cancelling/interrupting an upload cannot undo a GitHub request already in flight, so the UI retains its pending preview/ID and asks the editor to refresh before retrying. Repeated IDs cannot overwrite an existing image. Public URL copying makes the deployment delay explicit. Pending source files are held in memory, not browser recovery storage; refresh/sign-out warns but cannot restore a discarded local file. Post text and selected image URLs/alt text still use existing draft recovery.

### Media API

All routes are under the existing `/api/admin` Access application and require verified JWT signature/issuer/audience/expiry and the same administrator allowlist. `LOCAL_ADMIN` cannot bypass media authentication. Mutations require same-origin `Origin`, JSON, Zod validation and bounded streaming request reads. POST bodies are capped at 1,100,000 bytes (including base64); other media mutation bodies are capped at 4096 bytes. Preview responses are `image/webp`, `no-store`, `nosniff` and carry a restrictive CSP. No remote URL fetch or arbitrary upload format is accepted.

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/api/admin/media` | Items and warnings |
| POST | `/api/admin/media` | `{ name, uploadId, alt, content }` (base64 optimised WebP); returns item with commit SHA |
| GET | `/api/admin/media/:name` | Image details from the repository |
| GET | `/api/admin/media/:name/preview` | Validated protected bytes, including before public deployment |
| GET | `/api/admin/media/:name/references` | Saved collection references |
| PUT | `/api/admin/media/:name` | `{ sha, revision, alt }` to update the default description |
| DELETE | `/api/admin/media/:name` | `{ sha }`; rechecks references and returns deletion commit SHA |

Errors retain existing meaningful status codes: 400 validation, 401/403 identity/origin, 404 missing media, 409 duplicate/concurrent write/in-use (`references` included for in-use), 413 size/storage limit, 429 rate limit with retry hint, and generic 502/503 backend/scan/configuration failures. Mutation failures are not automatically retried.

### Media validation and configuration

No new Cloudflare bindings, Access applications, environment variables, GitHub permissions or external services are required. Retain the existing protected `/admin/*` and `/api/admin/*` paths, Worker-first asset routing, App credentials and optional deployment-check configuration. Ensure build watch paths include `public/uploads/` and the repository's normal content paths if custom watch filters are configured; external Cloudflare console settings were not inspected or changed. Wrangler bundles the Wasm module through the package's supported workerd import. Older browsers without `createImageBitmap`, canvas WebP output or native dialog support are not supported by the new picker.

Added files: `src/lib/media.js`; `MediaLibrary.tsx`, `MediaPicker.tsx`, `media-client.ts`; `worker/media/{api,provider,references,image,decoder,runtime}.js`; `tests/media.test.mjs`, optional `tests/media.browser.mjs`, and three small real-image fixtures. Updated the shell, shared editor/styles, content request limit helper, local-image existence validation, optional alt-text schemas, public featured alt attributes, manifests and docs.

The media tests cover real pixel decoding/transparency, signature/type checks, malformed containers/streams, metadata stripping, size/dimension limits, filename uniqueness/traversal, atomic image/metadata commits, duplicate uploads, revision conflicts, reference detection, safe deletion, rate limits, interrupted streams, unauthorised media endpoints, Markdown insertion, schema compatibility and rejecting deleted content selections. The browser integration pass used real canvas optimisation and the real media API/decoder with a test-only repository provider, covering upload review/progress, duplicate prevention, description edits, URL copying, picker focus/mobile overflow, unsaved text retention, featured/Markdown image selection, draft/publish flow, in-use deletion and 5000px resizing. A local workerd test verified actual decoder initialisation and validation (using the installed runtime's supported test compatibility date; production configuration unchanged). Temporary Astro fixtures verified both collections render featured/body alt text and copy uploads unchanged; fixtures were removed and the normal build restored. The production build, Astro check and all Node tests pass. The final local Worker dry run bundles to approximately 849 KiB gzip, including the validator. No live GitHub writes, pushes or deployments were made.

Repository-backed storage is suitable for this deliberately small library; every image remains in Git history after deletion, so the 50 MiB limit measures current images, not cumulative repository history. Listings are not paginated, thumbnails load optimised originals lazily through the protected API, and upload bytes are not resumable. Review repository growth before increasing caps. R2 could reduce history growth for a future large media library, but is neither required nor introduced here.


The maintained end-to-end media regression suite is optional and does not add Playwright to production dependencies. To reproduce it locally:

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium
npm run build
npm run test:media:browser
```

The script opens an ephemeral loopback port, runs the real image optimiser/API/decoder against a test-only repository provider, and shuts down afterward. It never loads GitHub credentials, commits or deploys to a real repository. The test provider is confined to the test file; production API configuration has no mock mode. Normal `npm test` runs all 62 Node tests without requiring a browser. Browser screenshots are written under `/tmp/` for review.


Deployment ancestry regressions in `tests/deployment.test.mjs` cover identical/ahead/behind/diverged results, comparison direction, exact-match short-circuiting, bounded/shared caching, uncached API failures, malformed/missing data, optional check failures and current-asset API integration. The existing GitHub App Contents permission covers comparison reads; no new permissions, secrets or deployment configuration are required.
