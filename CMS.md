# ACTYPAA content administration

The React application at `/admin/` contains Dashboard, Subscribers, Events, Fundraising, Media Library and Site Settings. Convention Programme remains inactive. Subscriber signup uses Cloudflare Turnstile and the server-side Resend Contacts API; listing and exports use the configured Resend Segment. See [SUBSCRIBERS.md](SUBSCRIBERS.md) for setup, status semantics and the one-time R2 migration. Content operations use the standalone Worker and GitHub Contents API; no content is stored in R2. Astro remains static; draft filtering and existing fields are unchanged. Both collections now accept optional `imageAlt` text for featured images.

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
| `ACCESS_TEAM_DOMAIN`      | Existing bare Access team hostname                                                    |
| `ACCESS_AUD`              | Existing Access application's audience                                                |
| `GITHUB_DEPLOYMENT_CHECK` | Optional exact production GitHub check-run name; requires App Checks: Read            |
| `SITE_COMMIT_SHA`         | Optional build-only fallback for other CI providers; do not set a fixed runtime value |

4. Keep the existing Access application covering `/admin`, `/admin/*`, `/api/admin` and `/api/admin/*` on each enabled hostname. Use its existing audience and restrict the Access policy to committee identities. No new Access application or audience is required. The Access application's email policy is the sole browser CMS administrator allowlist. The CMS additionally verifies JWT signatures, issuer, audience, required expiry/issued-at/subject claims and a human email identity on every content API request. Missing configuration fails closed. `LOCAL_ADMIN` **never bypasses CMS authentication**, even on localhost; it retains its existing subscriber-only development behavior.
5. Confirm the branch's protection rules permit installation commits, and the existing Cloudflare Git integration watches `GITHUB_BRANCH`. This repository contains no GitHub Actions deployment workflow; the external Cloudflare build configuration could not be verified from source. No automatic deployment wiring was changed.
6. After configuring credentials, verify with an authorised committee account and a denied account on the real Access-protected hostname. Use an isolated repository/branch and staging Cloudflare deployment for the first real create/edit/delete check. The current polish work has not made live GitHub commits or deployments.

When removing an administrator, remove their email from the Access policy and revoke their Access sessions. Protect or disable every alternate hostname (including Workers and preview URLs); an exposed endpoint that only validates JWTs cannot independently observe policy revocation before a token expires. Keep `run_worker_first = true` and do not host admin assets separately from the Worker. Existing `workers_dev` and preview URL settings were preserved; without a valid Access JWT the Worker rejects admin requests there too. No Cloudflare console settings were changed.

## API

### Private ChatGPT connection (staging first)

Protect the exact staging hostname and `/mcp` path with a dedicated Cloudflare
Access application and enable [Managed OAuth](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/managed-oauth/).
Keep the browser CMS on its separate Access application and audience. Restrict
the MCP Access policy to approved operator identities. For one centrally managed
list of identities, attach the same reusable Access Allow policy to both
applications, only if those users should also have MCP access. Otherwise use
separate policies without any Worker email allowlist. Enable dynamic client
registration for the exact redirect URI shown by ChatGPT and leave localhost
and loopback disabled. Use a short access token lifetime (5–15 minutes).
Cloudflare serves OAuth discovery and resolves the opaque bearer token. The
Worker verifies the signed `Cf-Access-Jwt-Assertion` for the dedicated MCP
audience and requires a human email identity. Cloudflare Access alone decides
which operators are eligible. No operator email is configured in the Worker.
Removing an identity from a shared policy removes eligibility for both apps;
revoke existing Access sessions as part of offboarding.

| Worker variable         | Staging configuration                                   |
| ----------------------- | ------------------------------------------------------- |
| `ACCESS_TEAM_DOMAIN`    | Existing Access team hostname used to verify assertions |
| `CMS_PLUGIN_RESOURCE`   | Exact staging HTTPS URL ending in `/mcp`                |
| `CMS_PLUGIN_ACCESS_AUD` | Audience of the dedicated MCP Access application        |
| `CMS_PLUGIN_ROLE`       | `read` (default), `draft`, or `publish`                 |

The Worker assigns permissions separately from Managed OAuth. Every operator
admitted to the MCP application receives the configured Worker role. The read role
can list and get content. The draft role adds draft creation and editing. The
publish role adds publishing and edits to existing live content. Start with
read and enable write access after checking the isolated staging GitHub target.
Keep GitHub App credentials in Worker secrets.

Drafts are commits on the configured branch, hidden by Astro's draft filtering.
Updating an item preserves draft status. Publishing flips its draft flag and
returns the Git commit SHA. Check the corresponding build before treating it as
live. Use the existing committee CMS for deletion.

After approval, connect the staging URL as an OAuth-enabled custom MCP server
in ChatGPT. For a standalone private package, use the verified staging URL as
the `streamable-http` server in its `mcp.json` and an Agent Plugins 1.0
`plugin.json` manifest. Keep the connection private. See [ChatGPT connection setup](https://developers.openai.com/api/docs/guides/custom-mcp-server).

Verify discovery and OAuth login on staging, then test an unapproved account,
the read-only Worker role, draft create/edit, stale SHA rejection, publishing, the
resulting Git commit and the staging Astro output. Also verify browser Access
sign-in on staging. Production setup is a separate rollout decision.

For each `collection` (`events` or `fundraising`):

| Method | Route                                        | JSON body / result                                                                             |
| ------ | -------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| GET    | `/api/admin/content/:collection`             | `{ items: [...] }`                                                                             |
| GET    | `/api/admin/content/:collection/:id`         | `{ item: ... }`                                                                                |
| POST   | `/api/admin/content/:collection`             | `{ id, metadata, body }`, returns `{ item }` with 201                                          |
| PUT    | `/api/admin/content/:collection/:id`         | `{ sha, metadata, body }`, returns `{ item }`                                                  |
| DELETE | `/api/admin/content/:collection/:id`         | `{ sha }`, returns `{ ok: true, commitSha }`                                                   |
| GET    | `/api/admin/content/summary`                 | Collection statistics (with partial errors), recent content commits and current asset revision |
| GET    | `/api/admin/content/deployment?sha=<commit>` | State and explanation for the exact commit SHA                                                 |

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

- `modules/cms/react/`: shared shell, collection/settings editors, media picker/library, dashboard and deployment status.
- `modules/cms/lib/`: Markdown/slug safety, browser image validation, local recovery and reconciliation.
- `modules/cms/services/content.js`: shared HTTP/MCP content-save validation and publishing.
- `modules/cms/worker/`: GitHub App provider, Markdown serialization, CMS/MCP APIs, media and settings services.
- `src/cms/`: ACTYPAA collection/path configuration, settings field definitions, programme review UI and subscriber extension.
- `src/lib/content.js`, `src/lib/settings.js`, `src/lib/programme.js`: host-specific schemas and convention rules.
- `worker/cms-host.js`, `worker/settings/dependency.js`, `worker/revision.js`: platform mount, programme snapshot hook and live build revision.
- `worker/index.js`, `src/components/admin/SubscriberAdmin.tsx`: host routing/subscriber functionality. Old CMS paths remain compatibility adapters.
- `modules/cms/tests/`: portable synthetic-host and dependency-boundary tests; root `tests/` retains host/API/browser/build coverage.

Modified: admin Astro entry point, SubscriberAdmin (navigation moved into shared shell), admin CSS, Worker dispatcher/auth verification, package manifests, `.dev.vars.example`, and README links. The initial CMS work preserved existing collection fields, content files and deployment configuration. Subscriber storage has since moved from R2 to Resend as documented in [SUBSCRIBERS.md](SUBSCRIBERS.md). An optional `imageAlt` schema field and public featured-image rendering support descriptive alt text without migrating existing posts. Public prose styling now constrains images and scrolling code blocks on small screens.

Initial implementation added `zod`, `yaml`, `react-markdown`, `mdast-util-from-markdown`. The earlier polish added no dependencies. The Media Library adds `@cf-wasm/photon` (plus its `@cf-wasm/internals` dependency) only to the Worker for real pixel decoding. Browser optimisation prefers native canvas WebP; `@jsquash/webp` provides an on-demand browser Wasm encoder when canvas returns PNG, no output or an encoding error. Existing `jose` handles Access verification and GitHub App JWT signing.

## Validation and limitations

Run `npm test`, `npm run check`, and `npm run build`. The suite includes portable-module tests and host tests across subscribers, CMS/MCP, settings, programme boundaries, media and deployment verification. A local Worker bundle can be checked with `npx wrangler deploy --dry-run` (never run an actual deploy during testing). Tests cover existing document round trips, slug/path safety, validation, safe Markdown, create/update/delete through a test-only provider, duplicate and stale SHA conflicts, CSRF, request limits, missing configuration, upstream status mapping, real RSA-signed JWT claim enforcement and GitHub App signing/token scope using intercepted transport. Existing subscriber tests still cover registration, storage, pagination, exports and unauthorised requests. Draft-filter assertions cover both public indexes and individual routes; the static production build validates current content against Astro's authoritative schemas. An additional local build check temporarily created CMS-generated published/draft fixtures in both collections, verified schema acceptance and published routes/listings, verified drafts were absent from both routes and indexes, removed the fixtures, and rebuilt the real site.

Chromium checks against the production build used browser-only intercepted API responses to verify edit, draft, publish, slug generation, preview, unsaved navigation confirmation, focus/Tab behavior, and no page overflow at 1280px and 390px. The browser check also verified Fundraising creation/deletion and the existing Subscribers empty state and export link. No production mock API exists. The polish browser pass additionally covered Dashboard statistics, listing warnings, recovery after page reload without network writes, sign-out cancellation, formatting focus, conflict copy/reload, duplicate-submission prevention, field validation, storage quota failure, Fundraising saves, and commit-specific pending/failure/live states at 1920px, 1280px and 390px. Public prose was checked on mobile with wide image and code-block fixtures. Build verification with a synthetic CI SHA confirmed the static marker, then a normal build restored the local marker to null. Actual GitHub writes and end-to-end Cloudflare Access login were **not** exercised during this work.

This is intended for a small committee content directory. Listing reads at most four documents concurrently and reuses up to 100 parsed documents only when fresh directory blob SHAs match; explicit reads always fetch the current repository version. Installation tokens are cached per Worker environment with a one-minute expiry margin and content token creation is single-flight. GitHub requests time out after 10 seconds. Only transient network/502/503/504 **reads** retry once. No mutation is retried automatically, including an ambiguous response. Malformed files produce per-list warnings and remain untouched; infrastructure/rate-limit failures stay visible rather than silently returning an empty collection.

Listings have no pagination and remain subject to Worker subrequest and GitHub rate limits. The Contents API directory limit is 1,000 entries; large directories require a paginated/tree-based provider. Dashboard counts exclude invalid files and indicate collection failures. Only flat `.md` filenames are supported. There is no rich-text editor, scheduled publication, recovery across devices, multi-tab merging, programme editor. Publication dates do not schedule posts. Deployment tracking observes the current asset revision and an optional configured GitHub check, not the entire Cloudflare rollout; older saved commits are verified through ancestry when a newer live build contains them, while missing comparison data stays unverified. No permissions, secrets or Cloudflare console settings were changed by this implementation.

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

| Limit             | Policy                                                                                                    |
| ----------------- | --------------------------------------------------------------------------------------------------------- |
| Source file       | Static JPEG, PNG or WebP; maximum 12 MiB                                                                  |
| Source dimensions | At most 8192px per side and 24 million pixels, checked before browser decoding                            |
| Stored file       | WebP only; maximum 750 KiB                                                                                |
| Stored dimensions | At most 2000px per side and 4 million pixels                                                              |
| Compression       | Browser WebP quality 0.82 initially, then 0.74 with further proportional resizing if needed; no upscaling |
| Transparency      | Canvas alpha preserved, verified by decoded-pixel tests                                                   |
| Metadata          | Browser canvas removes source metadata; Worker strips ICCP, EXIF and XMP chunks before storage            |
| Library           | Maximum 200 managed images and 50 MiB of current image files                                              |
| Reference scan    | At most 150 Markdown files, 120,000 bytes each; larger/unsupported scans block deletion                   |

SVG, HTML, GIF, HEIC, AVIF, animated PNG/WebP and unsupported containers are rejected initially. File extensions and browser MIME claims are not trusted: browser source headers and actual decoding are checked; the server parses the entire WebP container, checks declared dimensions before decoding, decodes pixels independently, validates dimensions/pixel count, and stores only the metadata-stripped bytes. Trailing data, unsupported chunks and incomplete/undecodable pixel streams are rejected. Browser optimisation is a convenience, never the security boundary.

`@cf-wasm/photon` is used through its explicit workerd entrypoint for platform-compatible Rust/Wasm pixel validation. Its approximately 1.5 MiB Wasm binary is Worker-only; the separate browser encoder fallback described below adds no image service. A header-only parser would be smaller but could not verify malformed compressed pixels. The decoder adapter frees Wasm image allocations on every successful decode; dimensions/file bounds apply before allocation. This uses the existing Worker, not another backend. Check that the deployment's Worker plan/CPU and subrequest limits accommodate image decoding and reference scans; large artwork can exceed the Free plan's small CPU allowance. No plan, limits or compatibility settings were changed automatically.

### Browser WebP compatibility

Some browsers, including iOS WebKit browsers, can decode WebP but return a PNG blob when canvas is asked to export WebP. The CMS detects the returned MIME type instead of interpreting this as an outdated browser. It keeps native encoding when available; otherwise it dynamically imports **`@jsquash/webp@1.5.0`**. Scalar and SIMD codec assets are emitted as same-origin hashed files by Vite, with the library selecting a supported codec. They are fetched only when needed; there is no CDN, external service, worker thread or new cross-origin isolation requirement.

Quality stays at 0.82/82 initially and 0.74/74 on resize retries, with lossless alpha quality, proportional resizing, no upscaling and the existing five-attempt/output-size limit. The 12 MiB input, 8192px/24-million-pixel decode guard, 2000px output and 750 KiB output limits remain unchanged. Metadata-free, compliant WebP input is decoded/validated and reused byte-for-byte; images needing resize or metadata/orientation/colour normalization still take the normal conversion path. Server static-image, pixel, size and metadata validation remains authoritative.

The repository currently sets no CSP on the admin HTML. No production CSP headers are weakened by this change; image-preview API responses retain their sandbox policy. If a host adds a restrictive admin `script-src`, permit same-origin module/asset loading and **`'wasm-unsafe-eval'`** for Wasm compilation on that admin page. JavaScript **`'unsafe-eval'`** is not required and should not be added. Existing inline Astro bootstrap scripts still need their usual hashes/nonces. The browser suite verifies the fallback with hashed bootstrap scripts and the Wasm-only permission, plus a blocked-compilation case that shows a recovery message instead of bypassing policy.

Encoder loading/processing failures advise reloading, trying a smaller static WebP file or asking an administrator to check encoder loading. They never recommend upgrading a browser merely because its native canvas returns PNG. Decoded bitmaps are closed and canvas buffers released on success/failure; preview object URLs retain their existing revocation lifecycle. Native encoding, PNG/null output fallback, transparency, WebP pass-through, oversize/invalid input and cleanup are regression-tested. iOS behaviour is simulated through canvas overrides; physical iPhone/iPad testing remains a useful final device check.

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

All routes are under the existing `/api/admin` Access application and require verified JWT signature/issuer/audience/expiry and a human email identity. The browser CMS administrator allowlist lives in Access. `LOCAL_ADMIN` cannot bypass media authentication. Mutations require same-origin `Origin`, JSON, Zod validation and bounded streaming request reads. POST bodies are capped at 1,100,000 bytes (including base64); other media mutation bodies are capped at 4096 bytes. Preview responses are `image/webp`, `no-store`, `nosniff` and carry a restrictive CSP. No remote URL fetch or arbitrary upload format is accepted.

| Method | Route                               | Purpose                                                                                  |
| ------ | ----------------------------------- | ---------------------------------------------------------------------------------------- |
| GET    | `/api/admin/media`                  | Items and warnings                                                                       |
| POST   | `/api/admin/media`                  | `{ name, uploadId, alt, content }` (base64 optimised WebP); returns item with commit SHA |
| GET    | `/api/admin/media/:name`            | Image details from the repository                                                        |
| GET    | `/api/admin/media/:name/preview`    | Validated protected bytes, including before public deployment                            |
| GET    | `/api/admin/media/:name/references` | Saved collection references                                                              |
| PUT    | `/api/admin/media/:name`            | `{ sha, revision, alt }` to update the default description                               |
| DELETE | `/api/admin/media/:name`            | `{ sha }`; rechecks references and returns deletion commit SHA                           |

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
npm run test:media:browser
```

The script opens an ephemeral loopback port, runs the real image optimiser/API/decoder against a test-only repository provider, and shuts down afterward. It never loads GitHub credentials, commits or deploys to a real repository. The test provider is confined to the test file; production API configuration has no mock mode. Normal `npm test` runs all 79 Node tests without requiring a browser. Browser screenshots are written under `/tmp/` for review.

Deployment ancestry regressions in `tests/deployment.test.mjs` cover identical/ahead/behind/diverged results, comparison direction, exact-match short-circuiting, bounded/shared caching, uncached API failures, malformed/missing data, optional check failures and current-asset API integration. The existing GitHub App Contents permission covers comparison reads; no new permissions, secrets or deployment configuration are required.

## Site Settings

**Site Settings** edits one structured document: **`src/data/site.json`**. The approved fields are shared by the React form, Worker Zod validation and Astro build through `src/lib/settings.js`. There is no database, R2 object or runtime settings fetch for public pages. `src/data/site.ts` validates the checked-out JSON once during a build and exports it to the public templates. This is the sole editable source for these values.

### What the committee can edit

| Section                   | Approved public information                                                                                                                                                                                           |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| General information       | Homepage/default browser title and description, organisation display name, introductory paragraph and regional location                                                                                               |
| Homepage content          | Main heading (up to six lines, with the final line using existing emphasis), convention/about button labels, About heading/paragraph, getting-involved heading/message/link label and newsletter heading/introduction |
| Convention information    | Name, short announcement, provisional date announcement, optional start/end dates and times, venue name/address, description, registration URL and public information message                                         |
| Contact information       | Optional public email, phone number and contact-page introduction                                                                                                                                                     |
| Social and external links | Fixed Facebook/Instagram URL slots; registration URL is in the convention section                                                                                                                                     |
| Footer content            | Optional additional committee note; public contact details and social links are reused from their own sections                                                                                                        |

Fields contain plain text, not Markdown, HTML, scripts or embeds. HTML delimiters/control characters, unexpected fields, unsafe URL schemes/credentials, invalid emails, invalid date ranges and oversized values are rejected. URL slots allow only http(s); clearing a URL hides that link or restores the registration-update destination. Optional missing fields/groups normalize to empty strings; required branding/homepage fields must remain valid. Confirmed dates accept ISO calendar dates and 24-hour times interpreted as Canberra local time. A time requires its corresponding date, and the end cannot precede the start. Clearing confirmed dates uses the provisional announcement, or “Dates to be confirmed” when that too is blank. Venue details can stay unconfirmed without inventing a venue or placeholder date.

### Where changes appear

- The homepage retains its existing structure, classes, typography, cards, buttons and signup form. Text is read from the settings document; committees cannot add sections or change destinations except through approved link slots.
- The shared header uses the organisation display name/location and registration destination. About links work from other pages, and the Fundraising navigation spelling is corrected.
- `BaseLayout` uses the configured title/description when a page does not supply its own. Page-specific titles/descriptions remain in source; the form help makes that scope explicit.
- The previously empty convention and contact placeholders now render the shared settings using existing layout/styles. The homepage and convention page reuse the same dates, venue and registration information. The contact page and footer reuse public contact/social details.
- The subscription page uses the same newsletter heading/introduction. Consent remains required; Turnstile, Resend privacy wording and subscriber API behaviour are documented in [SUBSCRIBERS.md](SUBSCRIBERS.md).
- The footer keeps the existing organisation expansion, AA Tradition 6 statement and copyright. The homepage Tradition 3 statement is also fixed in source. Logos, navigation structure, CSS/layout, templates, infrastructure, analytics, credentials and legal/Tradition statements are not editable settings.
- Convention name and overall dates come exclusively from `src/data/site.json`, including the interactive programme heading. Session records remain in `src/data/programme.json`; day navigation is derived from those session dates, with no separate editable day-date list. The empty About/get-involved page placeholders remain outside this feature; the existing homepage sections continue to serve that content, and getting-involved links now lead to Contact.

### Review, recovery and publication

1. Open **Site Settings** to load the configured GitHub branch. Expand only the relevant grouped sections and edit public information.
2. **Review changes** validates the full document, expands/focuses invalid fields, and shows readable before/after values. Editing again invalidates the previous review.
3. **Save and publish settings** asks for confirmation and creates one `cms: publish site settings` commit using the loaded file SHA. There is no separate settings draft status: unfinished settings are kept locally until publication is explicitly chosen.
4. A successful save reports the returned Git commit and uses the existing ancestry-aware deployment indicator. The site changes only after the existing deployment pipeline successfully builds/serves the new settings; a successful commit alone does not establish that it is live. Recent Dashboard activity now includes settings commits, merged/deduplicated with collection content commits.

A synchronous lock prevents duplicate saves. Navigation/reload/sign-out warnings protect unsaved work, including recovery awaiting review. Settings recovery uses `actypaa:recovery:v1:settings` in device storage plus a tab-specific session copy, retaining the original baseline and SHA. Copies do not expire automatically. Other clean tabs cannot erase a pending backup; another tab's edits produce a warning. Device storage retains one pending copy, while each open tab keeps its own session copy. Storage failures retain in-memory edits and provide a copy-before-leaving warning. Copies remain device/origin-specific and may remain after sign-out; clear them on shared devices.

When repository settings have changed since the recovery was recorded, the editor immediately warns you. Choose **Review recovered changes**, then select the fields to recover. Untouched fields retain the newest repository values; local-only changes are selected by default. For a field changed both locally and remotely, explicitly choose **Keep my recovered change** or **Keep latest website value**. Values are shown under the familiar section/field labels and preserve line breaks. **Apply selected recovery** adopts the latest repository baseline and SHA; it does not publish. If interrupted publication already saved your values, matching values are recognised without a conflict. Reloading during review retains the original recovery; choices can be made again against the newly loaded version.

On SHA conflict or an uncertain network result, edits remain visible and saving pauses. **Review against latest settings** fetches the newest version and opens the same comparison without discarding local changes. **Copy local settings** supplies an optional backup with selectable text fallback. **Discard local settings** requires confirmation. No force overwrite or automatic write retry is offered. Missing/malformed repository data must be repaired by a maintainer; no guessed SHA is used.

### Convention and programme dates

Overall dates, times and the unconfirmed date announcement have one source: **Site Settings → Convention information**. Homepage, convention page and programme use the same date formatter and document. Calendar dates and wall times use `Australia/Sydney`, independent of the reader's timezone. Nonexistent spring-forward times are rejected; ambiguous autumn times use the earlier occurrence.

Programme documents marked `demonstration: true` contain illustrative sessions; the public programme labels them and their day navigation accordingly, never as confirmed convention details. The deterministic programme test fixture remains illustrative independently of the live schedule. Date changes that differ from demonstration sessions list affected titles/dates and require an explicit acknowledgement during review. This acknowledgement is not stored as a setting. A source maintainer must replace the fixtures and set `demonstration: false` before publishing a confirmed schedule.

For an official programme, each session must fall inside the inclusive configured start/end dates (a missing end means a single day). If an opening time is set, first-day sessions cannot start before it; if a closing time is set, last-day sessions cannot finish after it. Starting exactly at opening or ending exactly at closing is allowed. Intermediate days are unrestricted by those clock times. Blank times impose no clock-time restriction. Date/time conflicts identify the affected sessions beside the relevant settings fields and during review, using readable dates and Canberra local times.

Sessions must end strictly after they start on the same day. Zero-duration and overnight sessions are rejected; the current data model has no session end-date field. Invalid dates, malformed times and nonexistent spring-forward times are rejected even for demonstration data. All duration and boundary comparisons use actual Sydney instants. Ambiguous autumn times consistently mean the earlier occurrence for both sessions and convention boundaries; selecting the second occurrence is not currently supported. No session is automatically moved or shortened. With unconfirmed dates, the official schedule is hidden rather than displaying placeholder dates. Official sessions outside date/time boundaries block publication and public builds; keep the original dates or ask a maintainer to reschedule/withdraw the affected sessions in source, then reload and review. The CMS never automatically moves sessions and does not provide a programme editor. Session IDs, navigation, category/search filters and bookmarks are preserved.

Date publication validates the programme and settings at a single Git commit, checks the reviewed programme SHA (including when only a convention time changes) and advances the branch without force. A concurrent repository edit produces a conflict instead of publishing an unchecked combination. Failed ref updates can leave unreachable Git objects, but never change unrelated repository paths. Other settings continue using optimistic Contents API writes. A programme-loading failure leaves text editing available but blocks date changes. Existing App Contents read/write permissions cover Git Data API operations; no new service or secret is required.

### API, security and configuration

| Method | Route                 | Request / response                                                                                    |
| ------ | --------------------- | ----------------------------------------------------------------------------------------------------- |
| GET    | `/api/admin/settings` | `{ settings, sha, programme?, programmeError? }`                                                      |
| PUT    | `/api/admin/settings` | `{ settings, sha, programmeSha?, acknowledgeDemonstration? }`, returns `{ settings, sha, commitSha }` |

Only the exact `src/data/site.json` path can be read/written; no client path, repository, branch or template fields are accepted. GET/PUT share existing verified Cloudflare Access JWT checks and human email identity checks; the administrator allowlist lives in Access. `LOCAL_ADMIN` never bypasses settings authorization. PUT requires an exact same-origin Origin header, JSON, strict Zod validation and a bounded 24,000-byte request. Stored settings are also capped at 24,000 UTF-8 bytes. Responses are `no-store`/`nosniff`; field-level validation, conflicts, rate limits with retry hints and sanitized backend errors use the established CMS response conventions. Repository corruption is not silently replaced with competing defaults.

The provider composes the existing `GitHubContentProvider`, retaining the working native-fetch wrapper, App authentication, configured repository/branch, read retries, mutation behavior and permissions. The public defaults are the initial values in the JSON, taken from the existing homepage rather than a second hidden defaults file. No runtime public API dependency or additional package is introduced.

No new environment variables, secrets, bindings, App permissions or Access application are required. Existing `/admin/*` and `/api/admin/*` protection must include `/api/admin/settings`. If the Cloudflare build uses custom watch filters, include **`src/data/site.json`** as well as existing content/media paths. Build/deploy commands, Cloudflare console settings and programme storage are unchanged. The full feature, including the new JSON, must be reviewed and deployed together before live editors can use it.

Added: `src/data/site.json`, build-time `src/data/site.ts`, `src/lib/settings.js`, `worker/settings/{provider,api}.js`, `SettingsAdmin.tsx`, shared `SocialLinks.astro`, and settings test files. Modified: admin navigation/shared request helper, Worker dispatch/recent activity, BaseLayout/header/footer/homepage/subscription page, previously empty convention/contact pages and small scoped readability/form styles. Dependencies added: **none**.

### Validation

`tests/settings.test.mjs` covers independent settings fixtures, optional/missing values, plain-text/URL/email/phone/date validation, unexpected fields, exact-path GitHub reads/writes, malformed/missing settings, request limits, SHA conflicts, rate-limit errors, verified-auth routing, local recovery, change review, settings activity and deployment ancestry integration. Existing content, subscriber, media and deployment tests remain in the default `npm test` suite (including settings reconciliation and programme date regressions).

Additional maintained integration scripts:

```sh
npm run test:settings:build
# With the optional Playwright setup described above; builds its own fixture site:
npm run test:settings:browser
```

The build script uses a disposable fixture checkout: it supplies deterministic settings, programme and Markdown files, checks shared public rendering, optional fallbacks, draft filtering, empty/missing collections and rejection of invalid settings, then removes that checkout. It never rewrites production content, output or caches. Browser suites also build and serve fixture checkouts rather than the current production programme. The browser suite uses the real schema/API/provider with a test-only in-memory GitHub transport on an ephemeral loopback server. It covers editing, field errors, review focus, no auto-commits, local recovery after reload, sign-out cancellation, duplicate-save protection, conflict copy/reload, ancestry deployment status, storage failure, keyboard focus and 1280px/390px layouts. The browser tool is optional and is not added to production dependencies. No live GitHub writes, pushes or deployments were performed during implementation.

Limitations: no per-page metadata editor, arbitrary sections, general-purpose link list, HTML/rich-text input, draft settings branch, cross-device recovery or multi-tab merging. A manually changed schema/version may require a source migration. Programme session maintenance remains a source-code task; overall dates are controlled only through Site Settings and official session bounds are checked at publication/build time. Multiple tabs retain tab-specific recovery, but cross-device recovery is not provided. Explicit page-specific metadata and AA/legal/Tradition copy remain the responsibility of source maintainers.

`tests/reconciliation.test.mjs` covers three-way merges, explicit conflicts, nested/multiline values, interrupted saves, latest-SHA recovery, Sydney daylight-saving transitions, programme bounds, demonstration acknowledgement and atomic branch-conflict handling. The optional settings browser suite also covers public programme navigation, filtering and persistent bookmarks.

`tests/programme-boundaries.test.mjs` covers opening/closing equality and violations, first/last/intermediate days, optional times, invalid/zero-duration/overnight sessions, both Sydney daylight-saving transitions, demonstration acknowledgement and API field feedback. Time-only publication regressions also retain the existing snapshot/SHA and concurrent-branch safeguards.

## CMS/MCP module boundary

The implementation now lives under [`modules/cms/`](modules/cms/README.md), a private versioned source module. No separate repository or submodule has been created. The module imports no ACTYPAA `src/` files. Its configuration, Worker and React entrypoints and extraction plan are documented in that module README.

`src/cms/config.js` supplies the collections, metadata schemas, repository directories, settings schema, media directory/URL prefix, recovery namespace and MCP description. `src/cms/admin.tsx` composes the reusable React shell with ACTYPAA branding, field definitions, metadata previews, programme review and the host-owned SubscriberAdmin. Public pages/content/SEO and all convention date utilities/data remain in the host. Existing browser recovery keys are deliberately preserved.

`worker/index.js` continues routing public assets and subscriber requests and mounts the platform through `worker/cms-host.js`. Cloudflare Access policy values and GitHub repository/branch credentials remain host environment bindings. The shared verifier preserves signed claims/audience/expiry and human email validation; browser and MCP operator eligibility come from Access policies, with separate application audiences. Subscriber-only local development policy never bypasses CMS/MCP verification. HTTP and MCP content actions share one configured publishing service/provider. Media reference scans use host collection paths, not a built-in Events/Fundraising list.

Convention settings cross-document validation remains in `worker/settings/dependency.js` and `worker/settings/programme.js`. The portable settings service owns exact-path writes, optimistic file SHA checks, snapshot commits and non-forced ref updates; the host callback owns programme rules, demonstration acknowledgement and reviewed programme SHA. No programme logic or subscriber operations were moved into the platform.

No new deployment variables, libraries, infrastructure, production configuration or public routes were introduced. The module now has an independent lockfile and isolated verification/portable CI; the host retains its own dependency installation. `npm run verify` includes the portable tests. Remaining phase-one constraints include the common Markdown metadata envelope, two-level settings groups, fixed admin/MCP mounts, shared CSS-variable contract and host build of module TSX. Legacy import adapters remain to preserve tests/callers and should be reviewed before final extraction. No live GitHub writes, commits, pushes or deployments were performed for this separation.

### Phase two: package, navigation and style integrity

The CMS is independently installable using `npm ci --prefix modules/cms`; `npm run verify --prefix modules/cms` checks local dependency ownership, portable tests and React types. `npm run verify:isolated --prefix modules/cms` creates a temporary copy without host sources or dependencies, installs from the module lock and verifies it. Both root and module lockfiles are maintained separately; no shared package versions were upgraded. React/ReactDOM remain peers with matching development installs; the host bundler deduplicates React/ReactDOM/Zod when both installs exist.

The host CI now includes an isolated CMS job. The portable `modules/cms/.github/workflows/ci.yml` template is ready to become a root workflow on future extraction. Neither workflow needs publishing secrets for verification. See the [module installation/CI guide](modules/cms/README.md) for exact commands and lock maintenance.

All reusable CSS uses `cms-` classes, including `.cms-admin`, `.cms-shell`, `.cms-heading` and `.cms-brand-icon`. ACTYPAA's subscriber count, avatar, export and footer CSS stays in `src/components/admin/subscriber.css`, with `subscriber-` names. Public prose remains `.content-prose`; its shared host rules also style the CMS's `.cms-prose` preview. The change preserves the existing appearance and controls rather than adding a new theme.

Navigation descriptors are validated by `defineCmsConfig()` and again when mounting the React shell. Collections use their dictionary key; extensions and placeholders supply `{ id, label }` (the UI additionally supplies `render` for extensions). Built-in IDs `dashboard`, `media-library`, `site-settings`, plus `media`/`settings` aliases, are reserved. Built-in labels and all other labels must be unique after Unicode/case/whitespace normalization. The Subscribers extension is `subscribers`; human-readable labels can change without changing active identities. Invalid descriptors fail before a request or user interaction instead of silently selecting another module.

Standalone extraction still requires an authorised repository/submodule, release/upgrade policy and integration-path updates; a package-owned browser/Worker harness remains optional future work. Dependency locking, independent verification, CI templates and CSS/navigation boundaries are no longer blockers. No content, authentication, publishing or production infrastructure contracts changed in this phase.

### Registering a host administration extension

`src/cms/admin.tsx` resolves configured extension IDs using the typed host registry in `src/cms/extension-registry.ts`. `SubscriberAdmin` is registered only as `subscribers`; there is no fallback component. Registry entries reject duplicate IDs and IDs with noncanonical case/whitespace. Missing registrations fail while constructing the admin configuration, before navigation is rendered. Labels and ordering still come from `cmsConfig.extensions`.

To add a future host extension, implement its component, add its `{ id, label }` descriptor in `src/cms/config.js`, then register it in `src/cms/admin.tsx`:

```tsx
// Example only: once a host ReportsAdmin component exists.
import ReportsAdmin from "../components/admin/ReportsAdmin";
const extensionComponents = defineExtensionComponents([
  ["subscribers", SubscriberAdmin],
  ["reports", ReportsAdmin],
]);
// cmsConfig.extensions includes { id: "reports", label: "Reports" }.
const extensions = resolveAdminExtensions(
  cmsConfig.extensions,
  extensionComponents,
);
// Use extensions in adminConfig.
```

Components receive `AdminExtensionProps`, including `onDirty(boolean)` for the existing unsaved-navigation safeguard (components without edits may ignore it). Registration and rendering remain entirely within the ACTYPAA host; adding an extension requires no reusable CMS change. This example does not introduce a Reports extension.


### Deterministic fixtures versus production content

Tests that expect exact editorial values use [`tests/fixtures/`](tests/fixtures/README.md). Markdown round trips, settings defaults/recovery, convention boundary cases and browser programme navigation no longer read mutable production examples. Changing a contact address, confirming a venue, replacing demonstration sessions or deleting a post does not change their inputs.

The read-only `tests/production-content.test.mjs` validates the current checkout's settings and programme schemas, safe Markdown/frontmatter, regular-file structure and applicable cross-document schedule bounds. It makes no assertions about editorial text, particular IDs or collection counts, and accepts missing/empty collection directories. Normal Astro production builds still enforce the public collection schemas and settings/programme constraints.

`npm run test:settings:build`, `npm run test:settings:browser` and `npm run test:media:browser` use temporary build checkouts seeded only with test fixtures. They do not overwrite production files and restore them later; genuine data, managed uploads, `dist/` and build caches remain separate. This also protects concurrent editing and interrupted test runs. Optional Playwright setup is unchanged; browser scripts now build their own fixture sites.

A GitHub collection directory may disappear after its final Markdown document is deleted. Listing reports zero items only after a successful complete repository-tree read confirms that configured directory is absent. Missing repositories/branches, inconsistent or truncated trees, permissions errors and rate limits remain errors. Public fixture builds cover both missing directories and stale-cache removal after final deletion; no placeholder posts or `.gitkeep` files are required.
