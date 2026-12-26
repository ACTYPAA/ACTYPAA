# Implementation inventory and historical validation

Historical engineering notes preserved from the supplied CMS documentation. File locations, test counts and bundle sizes describe implementation stages and may not reflect the current checkout. Use the architecture, configuration and testing guides for current procedures.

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

Modified: admin Astro entry point, SubscriberAdmin (navigation moved into shared shell), admin CSS, Worker dispatcher/auth verification, package manifests, `.dev.vars.example`, and README links. The initial CMS work preserved existing collection fields, content files and deployment configuration. Subscriber storage has since moved from R2 to Resend as documented in [subscription reference](../reference/subscriptions.md). An optional `imageAlt` schema field and public featured-image rendering support descriptive alt text without migrating existing posts. Public prose styling now constrains images and scrolling code blocks on small screens.

Initial implementation added `zod`, `yaml`, `react-markdown`, `mdast-util-from-markdown`. The earlier polish added no dependencies. The Media Library adds `@cf-wasm/photon` (plus its `@cf-wasm/internals` dependency) only to the Worker for real pixel decoding. Browser optimisation prefers native canvas WebP; `@jsquash/webp` provides an on-demand browser Wasm encoder when canvas returns PNG, no output or an encoding error. Existing `jose` handles Access verification and GitHub App JWT signing.

## Initial CMS and polish validation

Run `npm test`, `npm run check`, and `npm run build`. The suite includes portable-module tests and host tests across subscribers, CMS/MCP, settings, programme boundaries, media and deployment verification. A local Worker bundle can be checked with `npx wrangler deploy --dry-run` (never run an actual deploy during testing). Tests cover existing document round trips, slug/path safety, validation, safe Markdown, create/update/delete through a test-only provider, duplicate and stale SHA conflicts, CSRF, request limits, missing configuration, upstream status mapping, real RSA-signed JWT claim enforcement and GitHub App signing/token scope using intercepted transport. Existing subscriber tests still cover registration, storage, pagination, exports and unauthorised requests. Draft-filter assertions cover both public indexes and individual routes; the static production build validates current content against Astro's authoritative schemas. An additional local build check temporarily created CMS-generated published/draft fixtures in both collections, verified schema acceptance and published routes/listings, verified drafts were absent from both routes and indexes, removed the fixtures, and rebuilt the real site.

Chromium checks against the production build used browser-only intercepted API responses to verify edit, draft, publish, slug generation, preview, unsaved navigation confirmation, focus/Tab behavior, and no page overflow at 1280px and 390px. The browser check also verified Fundraising creation/deletion and the existing Subscribers empty state and export link. No production mock API exists. The polish browser pass additionally covered Dashboard statistics, listing warnings, recovery after page reload without network writes, sign-out cancellation, formatting focus, conflict copy/reload, duplicate-submission prevention, field validation, storage quota failure, Fundraising saves, and commit-specific pending/failure/live states at 1920px, 1280px and 390px. Public prose was checked on mobile with wide image and code-block fixtures. Build verification with a synthetic CI SHA confirmed the static marker, then a normal build restored the local marker to null. Actual GitHub writes and end-to-end Cloudflare Access login were **not** exercised during this work.

## Media implementation and validation

Added files: `src/lib/media.js`; `MediaLibrary.tsx`, `MediaPicker.tsx`, `media-client.ts`; `worker/media/{api,provider,references,image,decoder,runtime}.js`; `tests/media.test.mjs`, optional `tests/media.browser.mjs`, and three small real-image fixtures. Updated the shell, shared editor/styles, content request limit helper, local-image existence validation, optional alt-text schemas, public featured alt attributes, manifests and docs.

The media tests cover real pixel decoding/transparency, signature/type checks, malformed containers/streams, metadata stripping, size/dimension limits, filename uniqueness/traversal, atomic image/metadata commits, duplicate uploads, revision conflicts, reference detection, safe deletion, rate limits, interrupted streams, unauthorised media endpoints, Markdown insertion, schema compatibility and rejecting deleted content selections. The browser integration pass used real canvas optimisation and the real media API/decoder with a test-only repository provider, covering upload review/progress, duplicate prevention, description edits, URL copying, picker focus/mobile overflow, unsaved text retention, featured/Markdown image selection, draft/publish flow, in-use deletion and 5000px resizing. A local workerd test verified actual decoder initialisation and validation (using the installed runtime's supported test compatibility date; production configuration unchanged). Temporary Astro fixtures verified both collections render featured/body alt text and copy uploads unchanged; fixtures were removed and the normal build restored. The production build, Astro check and all Node tests pass. The final local Worker dry run bundles to approximately 849 KiB gzip, including the validator. No live GitHub writes, pushes or deployments were made.

## Site Settings implementation

Added: `src/data/site.json`, build-time `src/data/site.ts`, `src/lib/settings.js`, `worker/settings/{provider,api}.js`, `SettingsAdmin.tsx`, shared `SocialLinks.astro`, and settings test files. Modified: admin navigation/shared request helper, Worker dispatch/recent activity, BaseLayout/header/footer/homepage/subscription page, previously empty convention/contact pages and small scoped readability/form styles. Dependencies added: **none**.

## Related documentation

- [Current testing procedure](testing.md)
- [Current documented module layout](../architecture/cms-module.md)
- [Unresolved verification items](../operations/review-notes.md)

[Documentation index](../index.md)
