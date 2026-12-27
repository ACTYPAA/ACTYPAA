# Documentation audit: items to verify

This audit compares the four supplied Markdown files only. No repository, Cloudflare, GitHub, Resend account or deployment was accessed. Resolve these items against source and approved infrastructure settings before treating the documentation as fully current.

## Findings

| ID  | Source evidence                                                                                                                                                                                                                                            | Verification required                                                                                                                                           |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A01 | README.md line 194 says settings tests restore temporary settings changes. CMS.md lines 141 and 231 describe earlier temporary fixtures in the real build; lines 326 and 388, and README.md line 209, say current suites use disposable fixture checkouts. | Check the three browser/build scripts. Current guidance follows the later isolated-fixture description; earlier test history is explicitly retained as history. |
| A02 | CMS.md line 87 lists event metadata without an address field; SEO.md line 9 describes an optional address field for single-venue events.                                                                                                                   | Confirm exact field name, optionality, validation and CMS form support in the schema and HTTP/MCP contract. Neither account was silently rewritten.             |
| A03 | CMS.md line 227 says browsers without canvas WebP output are unsupported; lines 183–189 and README.md line 184 describe a Wasm fallback precisely for that situation.                                                                                      | Confirm actual minimum browser capabilities and update the compatibility sentence. Do not mistake missing native WebP encoding for an unsupported browser.      |
| A04 | CMS.md line 243 records 79 Node tests; other sections describe later regression suites. The 849 KiB gzip bundle figure (line 231) is also stage-specific.                                                                                                  | Rerun tests and dry-run bundle locally to establish current counts and sizes. Historical measurements are not current guarantees.                               |
| A05 | README.md line 91 recommends `npm ci`; SUBSCRIBERS.md line 85 uses `npm install`.                                                                                                                                                                          | Verify whether the latter is intentional. Prefer the committed lockfile for reproducible clean installs; the original subscriber instructions remain visible.   |
| A06 | CMS.md line 229 lists old media implementation locations; lines 125–134 and 334–356 document a portable module plus compatibility adapters.                                                                                                                | Verify exact current paths and which adapters remain. Historical inventory is separated from the current architectural description.                             |
| A07 | CMS.md line 135 describes subscriber storage as moved to Resend. SUBSCRIBERS.md lines 95–115 describe a migration requiring manual approval, reconciliation and eventual retirement.                                                                       | Confirm live cutover, backup retention and bucket status. No claim of completed migration or bucket deletion is made.                                           |
| A08 | README.md lines 168–172 and CMS.md lines 26–29 say external Cloudflare build settings were not inspected. CMS.md line 25 and SUBSCRIBERS.md line 77 document access requirements.                                                                          | Confirm actual branch, watch paths, enabled hostnames, Access policies, Workers resource allowances and deployment check name.                                  |
| A09 | CMS.md line 143 says real GitHub writes and Access login were not exercised during implementation; line 189 notes simulated iOS WebP behaviour.                                                                                                            | Verify authorised/denied identities, staging publication and actual iPhone/iPad behaviour separately. Do not infer production verification from mocked tests.   |
| A10 | SEO.md line 19 says no scheduled rebuild is configured; a daily deploy hook is presented as an option. CMS.md line 26 says no GitHub Actions deployment workflow, while line 350 describes verification CI.                                                | Verify whether a schedule now exists. Verification CI does not imply deployment CI. Do not introduce a scheduled deployment without approval.                   |

## Review sequence

Start with A02 and A03 (contract/compatibility), A07 and A08 (production and data status), then A01, A04–A06, A09 and A10 (test, inventory and deployment verification). Record resolutions in the affected canonical page and update this list.

## Related documentation

- [Testing guidance](../development/testing.md)
- [Content API](../reference/content-api.md)
- [SEO](seo.md)
- [Media](../architecture/media.md)
- [Migration runbook](r2-migration.md)

[Documentation index](../index.md)
