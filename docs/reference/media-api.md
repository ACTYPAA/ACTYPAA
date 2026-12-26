# Media HTTP API

For integration developers. The technical storage and validation policy is documented separately.

## Media API

All routes are under the existing `/api/admin` Access application and require verified JWT signature/issuer/audience/expiry and the same administrator allowlist. `LOCAL_ADMIN` cannot bypass media authentication. Mutations require same-origin `Origin`, JSON, Zod validation and bounded streaming request reads. POST bodies are capped at 1,100,000 bytes (including base64); other media mutation bodies are capped at 4096 bytes. Preview responses are `image/webp`, `no-store`, `nosniff` and carry a restrictive CSP. No remote URL fetch or arbitrary upload format is accepted.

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

## Related documentation

- [Storage, formats and deletion checks](../architecture/media.md)
- [Authentication and credentials](../operations/configuration.md)
- [Editor guide](../administration/media.md)

[Documentation index](../index.md)
