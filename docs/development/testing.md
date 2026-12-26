# Testing and validation

For developers. The newer fixture-isolation description is used for current guidance. Earlier implementation results are retained as historical evidence, not instructions to modify production files.

## Core commands

```bash
npm test
npm run check
npm run build
npx wrangler deploy --dry-run
```

`npm run check` runs Astro diagnostics. `npm run build` creates a production build, and Wrangler's dry run validates deployment packaging without publishing it. The automated tests do not replace testing real Cloudflare Access authentication or live GitHub operations.

## Deterministic fixtures versus production content

Tests that expect exact editorial values use `tests/fixtures/README.md` (repository file, not included in this archive). Markdown round trips, settings defaults/recovery, convention boundary cases and browser programme navigation no longer read mutable production examples. Changing a contact address, confirming a venue, replacing demonstration sessions or deleting a post does not change their inputs.

The read-only `tests/production-content.test.mjs` validates the current checkout's settings and programme schemas, safe Markdown/frontmatter, regular-file structure and applicable cross-document schedule bounds. It makes no assertions about editorial text, particular IDs or collection counts, and accepts missing/empty collection directories. Normal Astro production builds still enforce the public collection schemas and settings/programme constraints.

`npm run test:settings:build`, `npm run test:settings:browser` and `npm run test:media:browser` use temporary build checkouts seeded only with test fixtures. They do not overwrite production files and restore them later; genuine data, managed uploads, `dist/` and build caches remain separate. This also protects concurrent editing and interrupted test runs. Optional Playwright setup is unchanged; browser scripts now build their own fixture sites.

A GitHub collection directory may disappear after its final Markdown document is deleted. Listing reports zero items only after a successful complete repository-tree read confirms that configured directory is absent. Missing repositories/branches, inconsistent or truncated trees, permissions errors and rate limits remain errors. Public fixture builds cover both missing directories and stale-cache removal after final deletion; no placeholder posts or `.gitkeep` files are required.

## Settings and programme coverage

`tests/settings.test.mjs` covers independent settings fixtures, optional/missing values, plain-text/URL/email/phone/date validation, unexpected fields, exact-path GitHub reads/writes, malformed/missing settings, request limits, SHA conflicts, rate-limit errors, verified-auth routing, local recovery, change review, settings activity and deployment ancestry integration. Existing content, subscriber, media and deployment tests remain in the default `npm test` suite (including settings reconciliation and programme date regressions).

Additional maintained integration scripts:

```sh
npm run test:settings:build
# With the optional Playwright setup described below; builds its own fixture site:
npm run test:settings:browser
```

The build script uses a disposable fixture checkout: it supplies deterministic settings, programme and Markdown files, checks shared public rendering, optional fallbacks, draft filtering, empty/missing collections and rejection of invalid settings, then removes that checkout. It never rewrites production content, output or caches. Browser suites also build and serve fixture checkouts rather than the current production programme. The browser suite uses the real schema/API/provider with a test-only in-memory GitHub transport on an ephemeral loopback server. It covers editing, field errors, review focus, no auto-commits, local recovery after reload, sign-out cancellation, duplicate-save protection, conflict copy/reload, ancestry deployment status, storage failure, keyboard focus and 1280px/390px layouts. The browser tool is optional and is not added to production dependencies. No live GitHub writes, pushes or deployments were performed during implementation.

`tests/reconciliation.test.mjs` covers three-way merges, explicit conflicts, nested/multiline values, interrupted saves, latest-SHA recovery, Sydney daylight-saving transitions, programme bounds, demonstration acknowledgement and atomic branch-conflict handling. The optional settings browser suite also covers public programme navigation, filtering and persistent bookmarks.

`tests/programme-boundaries.test.mjs` covers opening/closing equality and violations, first/last/intermediate days, optional times, invalid/zero-duration/overnight sessions, both Sydney daylight-saving transitions, demonstration acknowledgement and API field feedback. Time-only publication regressions also retain the existing snapshot/SHA and concurrent-branch safeguards.

## Subscriber verification

Run `npm run verify` for mocked endpoint/CMS tests, Astro checks and the production static build. For browser verification, install the optional Playwright tooling as described at the top of `tests/subscribers.browser.mjs`, then run `npm run test:subscribers:browser`; it builds a disposable fixture and mocks the challenge script and submission responses, including native fallback. No test makes live Turnstile or Resend calls. The subscriber tests cover accepted/rejected challenges, expired/reused tokens, configuration, provider authentication/validation/rate-limit/network/timeout errors, duplicate/unsubscribed contacts, pagination, exports, Access protection, log privacy and migration consent. Failure scenarios do not need real emails or live contacts. After separately approving configuration and testing, check both public forms, keyboard/mobile feedback, no duplicate submit, expired-token reset, admin status/counts, both export formats and blocked unauthenticated endpoints. Do not deploy or create real subscriptions merely to run automated checks.

## Media and deployment checks

The maintained end-to-end media regression suite is optional and does not add Playwright to production dependencies. To reproduce it locally:

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium
npm run test:media:browser
```

The script opens an ephemeral loopback port, runs the real image optimiser/API/decoder against a test-only repository provider, and shuts down afterward. It never loads GitHub credentials, commits or deploys to a real repository. The test provider is confined to the test file; production API configuration has no mock mode. The media implementation recorded 79 Node tests at that time; the current count is not established by this archive. Normal `npm test` does not require a browser. Browser screenshots are written under `/tmp/` for review.

Deployment ancestry regressions in `tests/deployment.test.mjs` cover identical/ahead/behind/diverged results, comparison direction, exact-match short-circuiting, bounded/shared caching, uncached API failures, malformed/missing data, optional check failures and current-asset API integration. The existing GitHub App Contents permission covers comparison reads; no new permissions, secrets or deployment configuration are required.

## Related documentation

- [Independent module verification](../architecture/cms-module.md)
- [SEO tests](../operations/seo.md)
- [Historical implementation and test results](implementation-history.md)
- [Test documentation inconsistencies](../operations/review-notes.md)

[Documentation index](../index.md)
