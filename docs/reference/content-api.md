# Content HTTP API

For integration developers. All content routes use the protected Worker, with the source repository as the editorial authority. See the audit notes for the optional event address field discrepancy.

## Routes and contract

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

## Provider behaviour and limits

This is intended for a small committee content directory. Listing reads at most four documents concurrently and reuses up to 100 parsed documents only when fresh directory blob SHAs match; explicit reads always fetch the current repository version. Installation tokens are cached per Worker environment with a one-minute expiry margin and content token creation is single-flight. GitHub requests time out after 10 seconds. Only transient network/502/503/504 **reads** retry once. No mutation is retried automatically, including an ambiguous response. Malformed files produce per-list warnings and remain untouched; infrastructure/rate-limit failures stay visible rather than silently returning an empty collection.

Listings have no pagination and remain subject to Worker subrequest and GitHub rate limits. The Contents API directory limit is 1,000 entries; large directories require a paginated/tree-based provider. Dashboard counts exclude invalid files and indicate collection failures. Only flat `.md` filenames are supported. There is no rich-text editor, scheduled publication, recovery across devices, multi-tab merging, programme editor. Publication dates do not schedule posts. Deployment tracking observes the current asset revision and an optional configured GitHub check, not the entire Cloudflare rollout; older saved commits are verified through ancestry when a newer live build contains them, while missing comparison data stays unverified. No permissions, secrets or Cloudflare console settings were changed by this implementation.

## Related documentation

- [Authentication and configuration](../operations/configuration.md)
- [Private MCP API](mcp.md)
- [Media API](media-api.md)
- [Conflict recovery](../administration/recovery.md)
- [Contract discrepancies](../operations/review-notes.md)

[Documentation index](../index.md)
