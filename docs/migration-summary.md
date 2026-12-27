# Documentation migration summary

Source: uploaded ACTYPAA Archive(1).zip, containing README.md, CMS.md, SUBSCRIBERS.md and SEO.md. This is documentation-only; no code, repository, hosting, secrets or live data were modified.

## Adoption

1. Review [audit findings](operations/review-notes.md) against the actual checkout.
2. Back up or commit the existing four root documents before replacement.
3. Extract the ZIP at the repository root. Replace README.md and add the docs directory.
4. Remove the former root CMS.md, SUBSCRIBERS.md and SEO.md after reviewing the mapping. Git history retains the old documents. Search the rest of the repository for references to their old paths (including AGENTS.md, module README and tests) and update them; those files were not supplied or edited.
5. Review the documentation diff and run normal validation before committing. Nothing in this archive initiates publication.

## Editorial decisions

- Separate committee how-to guides, architecture, development, operations and API reference.
- Retain technical details from CMS.md, SUBSCRIBERS.md and SEO.md; move historical implementation and test notes into a dedicated history page.
- Remove duplicate high-level README sections in favour of canonical subsystem documents. Retain small safety summaries and decision-critical limits deliberately where useful to an editor.
- Preserve commands, request/response fields, limits, paths, warnings and provider references; add only organisational summaries and navigation.
- Repository-only references to module and fixture README files use explicit code paths rather than broken links inside the ZIP.
- The source is documentary evidence, not verification of current software or deployment. No ADRs with invented rationale, documentation CI, Starlight configuration or new implementation were created.

## Source mapping

Line ranges refer to the original four files. Blank lines and heading-only changes are immaterial.

### README.md

| Original lines | Destination                                                           |
| -------------- | --------------------------------------------------------------------- |
| 3-7            | [README.md](../README.md)                                             |
| 9-28           | [README.md](../README.md)                                             |
| 30-44          | [README.md](../README.md)                                             |
| 46-76          | [docs/architecture/overview.md](architecture/overview.md)             |
| 79-101         | [docs/development/getting-started.md](development/getting-started.md) |
| 102-111        | [docs/development/testing.md](development/testing.md)                 |
| 115-117        | [docs/architecture/overview.md](architecture/overview.md)             |
| 119-124        | [docs/administration/content.md](administration/content.md)           |
| 128-128        | [docs/architecture/overview.md](architecture/overview.md)             |
| 156-164        | [docs/operations/security.md](operations/security.md)                 |
| 166-172        | [docs/operations/deployment.md](operations/deployment.md)             |
| 174-178        | [docs/operations/handover.md](operations/handover.md)                 |
| 204-206        | [README.md](../README.md)                                             |

Other README ranges consolidated or replaced:

- 1–2: Replaced by root title.
- 8–8: Whitespace.
- 45–45: Whitespace.
- 77–78: Consolidated into architecture/cms-module.md, including independent installation and isolation commands.
- 112–114: Heading replaced by committee content guide.
- 125–127: Duplicate publication semantics in administration/content.md and publication.md.
- 129–155: Consolidated into operations/configuration.md and subscriber-configuration.md; workers.dev coverage retained in CMS setup.
- 165–165: Whitespace.
- 179–195: Media and Site Settings duplicate summaries replaced by full subsystem guides; outdated fixture wording recorded as A01.
- 196–203: Replaced by documentation index; retain official Astro and Cloudflare links below.
- 207–209: Fixture guidance consolidated into development/testing.md.

### CMS.md

| Original lines   | Destination                                                                         |
| ---------------- | ----------------------------------------------------------------------------------- |
| 3-3              | [docs/architecture/overview.md](architecture/overview.md)                           |
| 5-29             | [docs/operations/configuration.md](operations/configuration.md)                     |
| 33-73            | [docs/reference/mcp.md](reference/mcp.md)                                           |
| 75-91            | [docs/reference/content-api.md](reference/content-api.md)                           |
| 93-99            | [docs/administration/content.md](administration/content.md)                         |
| 101-105          | [docs/administration/recovery.md](administration/recovery.md)                       |
| 107-119          | [docs/operations/deployment.md](operations/deployment.md)                           |
| 109-109          | [docs/administration/publication.md](administration/publication.md)                 |
| 121-137          | [docs/development/implementation-history.md](development/implementation-history.md) |
| 139-143          | [docs/development/implementation-history.md](development/implementation-history.md) |
| 145-147          | [docs/reference/content-api.md](reference/content-api.md)                           |
| 151-161          | [docs/administration/media.md](administration/media.md)                             |
| 163-208          | [docs/architecture/media.md](architecture/media.md)                                 |
| 209-223          | [docs/reference/media-api.md](reference/media-api.md)                               |
| 227-227          | [docs/architecture/media.md](architecture/media.md)                                 |
| 229-231          | [docs/development/implementation-history.md](development/implementation-history.md) |
| 233-233          | [docs/architecture/media.md](architecture/media.md)                                 |
| 235-245          | [docs/development/testing.md](development/testing.md)                               |
| 249-249          | [docs/architecture/overview.md](architecture/overview.md)                           |
| 251-280          | [docs/administration/site-settings.md](administration/site-settings.md)             |
| 281-285          | [docs/administration/recovery.md](administration/recovery.md)                       |
| 287-297          | [docs/architecture/programme.md](architecture/programme.md)                         |
| 299-310          | [docs/reference/settings-api.md](reference/settings-api.md)                         |
| 312-312          | [docs/development/implementation-history.md](development/implementation-history.md) |
| 316-327, 329-332 | [docs/development/testing.md](development/testing.md)                               |
| 328              | [docs/reference/settings-api.md](reference/settings-api.md)                         |
| 334-381          | [docs/architecture/cms-module.md](architecture/cms-module.md)                       |
| 382-390          | [docs/development/testing.md](development/testing.md)                               |

Unmapped source lines are headings only: 1, 31, 149, 225, 247, 314.

### SUBSCRIBERS.md

| Original lines | Destination                                                                           |
| -------------- | ------------------------------------------------------------------------------------- |
| 3-3            | [docs/reference/subscriptions.md](reference/subscriptions.md)                         |
| 5-42           | [docs/operations/subscriber-configuration.md](operations/subscriber-configuration.md) |
| 44-73          | [docs/reference/subscriptions.md](reference/subscriptions.md)                         |
| 77-77          | [docs/operations/configuration.md](operations/configuration.md)                       |
| 79-81          | [docs/reference/subscriptions.md](reference/subscriptions.md)                         |
| 83-90          | [docs/development/getting-started.md](development/getting-started.md)                 |
| 91-91          | [docs/development/testing.md](development/testing.md)                                 |
| 93-116         | [docs/operations/r2-migration.md](operations/r2-migration.md)                         |
| 117-117        | [docs/reference/subscriptions.md](reference/subscriptions.md)                         |

Unmapped source lines are headings only: 1, 75.

### SEO.md

| Original lines | Destination                                 |
| -------------- | ------------------------------------------- |
| 3-29           | [docs/operations/seo.md](operations/seo.md) |

Unmapped source lines are headings only: 1.

## Validation

- 30 Markdown files.
- All 229 internal Markdown links resolved and all pages reachable from the root README.
- All code fences balanced.
- External site links retained, not fetched; repository-only references could not be verified from this archive.
- No application build, test suite, deployment or live service operation was performed.

## External project resources

- [Astro documentation](https://docs.astro.build/)
- [Cloudflare Workers documentation](https://developers.cloudflare.com/workers/)

[Documentation index](index.md)
