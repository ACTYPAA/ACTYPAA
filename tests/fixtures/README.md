# Deterministic test data

These files are owned by tests, not the CMS. Never publish them or restore them into production directories to repair a test failure.

- `content/events.md` and `content/fundraising.md`: complete, safe Markdown/frontmatter examples for serialization, schema and public draft/published route tests.
- `site.json`: a fixed settings baseline with deliberately blank optional fields and unconfirmed convention details. Tests may clone it to exercise filled/confirmed states; these are not assertions about the live website.
- `programme.json`: a fixed demonstration schedule used for date-boundary, navigation, filter and bookmark tests. Its session IDs, days and counts are deliberate test expectations, not required production content.
- `media.*`: small real image fixtures for optimization, decoding and transparency tests.

Unit/integration tests, simulated GitHub responses and browser tests use these fixtures when exact values are needed. `production-content.test.mjs` is the explicit read-only exception: it reads the current checked-out CMS documents and validates their schemas, supported file structure, safe Markdown and applicable programme constraints. It does not require particular posts, counts, contact values, empty optional fields or unconfirmed dates. Missing collection directories represent valid empty collections.

`tests/helpers/build-workspace.mjs` creates a disposable checkout under the OS temporary directory. It excludes production collections, site/programme documents and managed uploads, then supplies fixtures. All fixture writes, output and Astro/Vite caches stay there; only dependency tools are shared through `node_modules`. Fixture write helpers reject path escapes and dependency writes. Browser suites build/serve their own fixture checkout, and `settings.build.mjs` varies only that checkout. No backup/restore cycle touches genuine content or the host `dist/`; an interrupted test can leave a temporary directory, not modified production files.

When adding a test, choose between deterministic fixture behaviour and production contract validation explicitly. Never derive fixed test expectations from `src/content`, `src/data/site.json` or `src/data/programme.json`. Expected-invalid build cases must fail for the relevant validation reason, while unexpected build failures retain their full output.
