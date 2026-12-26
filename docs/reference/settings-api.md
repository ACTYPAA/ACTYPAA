# Settings HTTP API

For integration developers. Settings are a single structured JSON document; programme rules remain host-owned.

## API, security and configuration

| Method | Route                 | Request / response                                                                                    |
| ------ | --------------------- | ----------------------------------------------------------------------------------------------------- |
| GET    | `/api/admin/settings` | `{ settings, sha, programme?, programmeError? }`                                                      |
| PUT    | `/api/admin/settings` | `{ settings, sha, programmeSha?, acknowledgeDemonstration? }`, returns `{ settings, sha, commitSha }` |

Only the exact `src/data/site.json` path can be read/written; no client path, repository, branch or template fields are accepted. GET/PUT share existing verified Cloudflare Access JWT checks and administrator allowlisting. `LOCAL_ADMIN` never bypasses settings authorization. PUT requires an exact same-origin Origin header, JSON, strict Zod validation and a bounded 24,000-byte request. Stored settings are also capped at 24,000 UTF-8 bytes. Responses are `no-store`/`nosniff`; field-level validation, conflicts, rate limits with retry hints and sanitized backend errors use the established CMS response conventions. Repository corruption is not silently replaced with competing defaults.

The provider composes the existing `GitHubContentProvider`, retaining the working native-fetch wrapper, App authentication, configured repository/branch, read retries, mutation behavior and permissions. The public defaults are the initial values in the JSON, taken from the existing homepage rather than a second hidden defaults file. No runtime public API dependency or additional package is introduced.

No new environment variables, secrets, bindings, App permissions or Access application are required. Existing `/admin/*` and `/api/admin/*` protection must include `/api/admin/settings`. If the Cloudflare build uses custom watch filters, include **`src/data/site.json`** as well as existing content/media paths. Build/deploy commands, Cloudflare console settings and programme storage are unchanged. The full feature, including the new JSON, must be reviewed and deployed together before live editors can use it.

## Limitations

Limitations: no per-page metadata editor, arbitrary sections, general-purpose link list, HTML/rich-text input, draft settings branch, cross-device recovery or multi-tab merging. A manually changed schema/version may require a source migration. Programme session maintenance remains a source-code task; overall dates are controlled only through Site Settings and official session bounds are checked at publication/build time. Multiple tabs retain tab-specific recovery, but cross-device recovery is not provided. Explicit page-specific metadata and AA/legal/Tradition copy remain the responsibility of source maintainers.

## Related documentation

- [Programme and snapshot constraints](../architecture/programme.md)
- [Editable fields and workflow](../administration/site-settings.md)
- [Access and GitHub configuration](../operations/configuration.md)

[Documentation index](../index.md)
