# ACTYPAA repository instructions

## Project conventions

ACTYPAA is an Astro website with React administration interfaces, a Cloudflare Worker and GitHub-backed content management. Read [README.md](README.md) and the [documentation index](docs/index.md) before making changes.

- Inspect the relevant implementation, configuration, and existing tests before proposing changes. Documentation describes intended behaviour but may lag behind the code.
- Use Australian English for public-facing and documentation text. Preserve existing identifiers, API contracts, stylistic conventions and accessibility requirements unless the task explicitly calls for changes.
- Keep changes focused. Do not introduce unrelated refactors, dependencies, infrastructure or breaking changes.
- Treat unconfirmed convention details and demonstration programme sessions as illustrative, not official announcements.

## Development

Install dependencies from the committed lockfile:

```sh
npm ci
```

When starting the Astro development server, use background mode:

```sh
npm run dev -- --background
```

Manage the background server using:

```sh
npx astro dev status
npx astro dev logs
npx astro dev stop
```

Astro's development server does not provide Worker-backed APIs. For local testing of those APIs, follow [local development](docs/development/getting-started.md). Use isolated development credentials and never weaken authentication to make a test pass.

## Architecture and boundaries

- Keep public pages statically generated where practical. Introduce client-side or Worker functionality only where needed.
- Preserve the separation between the portable CMS/MCP module (`modules/cms/`) and the ACTYPAA host. The reusable module must not import host-specific `src/` files.
- Keep ACTYPAA-specific schemas, branding, programme rules, subscriber functionality and host extensions in the host. Supply them to the CMS through its configuration and documented integration points.
- Keep HTTP and MCP content operations aligned through their shared publishing service.
- Use the configured GitHub repository and branch as the editorial source of truth. Preserve draft exclusion, SHA-based conflict detection and commit-specific deployment verification.
- Respect the fixed Site Settings schema and programme constraints. Do not silently move or shorten sessions or introduce an alternative settings source.
- Treat the Resend Segment as the subscriber data source. Preserve consent, unsubscribe status and suppression semantics.

Consult [architecture and repository layout](docs/architecture/overview.md) and [CMS module boundaries](docs/architecture/cms-module.md) for further detail.

## Testing and validation

Run the checks appropriate to the change:

```sh
npm test
npm run check
npm run build
npx wrangler deploy --dry-run
```

Use `npm run verify` for the combined validation workflow. Consult [testing and validation](docs/development/testing.md) for focused regression suites, optional browser testing and fixture conventions.

- Add or update regression tests for changed behaviour, including relevant failures, permission checks and edge cases.
- Use deterministic fixtures and disposable build checkouts. Never overwrite production content, managed artwork, settings or programme data to run tests.
- Mock or intercept external services in automated tests. Do not create live subscribers, send email, write to GitHub through the CMS or use production credentials to exercise tests.
- For portable CMS changes, run the module's independent verification as well as relevant host tests. When changing module dependencies or package boundaries, also run isolated verification:

  ```sh
  npm ci --prefix modules/cms
  npm run verify --prefix modules/cms
  npm run verify:isolated --prefix modules/cms
  ```

- Keep root and module dependency manifests and lockfiles consistent with their respective dependency ownership.
- Report any checks not run, failures and remaining limitations. Do not claim live integration verification based on mocked tests.

## Security, privacy and publication

- Never commit secrets, credentials, private keys, local environment files, subscriber exports or real personal information in test fixtures. Do not expose sensitive data in browser responses, errors or logs.
- Preserve Cloudflare Access JWT verification, administrator allowlisting, request origin checks and validation. `LOCAL_ADMIN` is restricted to subscriber administration on loopback; it must never bypass CMS or MCP authentication.
- Retain the separate MCP audience and role restrictions, least-privilege GitHub credentials, bounded requests, sanitised errors and safeguards against ambiguous or duplicate writes.
- Respect AA anonymity and protect subscriber information. Use synthetic data in examples and tests.
- A successful repository commit is not evidence of a live deployment. Preserve the distinction between saved, built and verified-live states.
- Do not deploy, push to a deployment-triggering branch, publish content, modify live configuration or perform destructive operations against external services without explicit approval. Dry-run packaging is permitted for local validation.

See [security and privacy](docs/operations/security.md), [configuration](docs/operations/configuration.md) and [deployment](docs/operations/deployment.md).

## Project documentation

Maintain documentation as part of the same change as the implementation. Update the relevant canonical document when behaviour, interfaces, permissions, configuration, limits, data formats or operational procedures change.

| Change area                                                 | Documentation to consult and update as applicable                                                                                                                                                     |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Project architecture, module boundaries or host extensions  | [Architecture](docs/architecture/overview.md), [CMS module](docs/architecture/cms-module.md)                                                                                                          |
| Local development, dependencies, tests or fixtures          | [Local development](docs/development/getting-started.md), [Testing](docs/development/testing.md)                                                                                                      |
| Events, Fundraising or Markdown editing                     | [Content editing](docs/administration/content.md), [Content API](docs/reference/content-api.md)                                                                                                       |
| Media Library, image processing or storage                  | [Media Library](docs/administration/media.md), [Media architecture](docs/architecture/media.md), [Media API](docs/reference/media-api.md)                                                             |
| Site Settings or programme/date validation                  | [Site Settings](docs/administration/site-settings.md), [Programme rules](docs/architecture/programme.md), [Settings API](docs/reference/settings-api.md)                                              |
| Recovery, conflicts or publication status                   | [Recovery](docs/administration/recovery.md), [Publication status](docs/administration/publication.md), [Deployment](docs/operations/deployment.md)                                                    |
| Subscribers, Turnstile or Resend                            | [Subscriber administration](docs/administration/subscribers.md), [Subscriptions API](docs/reference/subscriptions.md), [Subscriber configuration](docs/operations/subscriber-configuration.md)        |
| Legacy subscriber migration                                 | [R2 migration](docs/operations/r2-migration.md)                                                                                                                                                       |
| MCP integration or roles                                    | [MCP integration](docs/reference/mcp.md)                                                                                                                                                              |
| Worker variables, permissions, authentication or deployment | [Configuration](docs/operations/configuration.md), [Configuration index](docs/reference/configuration-index.md), [Security](docs/operations/security.md), [Deployment](docs/operations/deployment.md) |
| SEO, indexing, analytics or event metadata                  | [Website SEO](docs/operations/seo.md)                                                                                                                                                                 |
| Maintenance, ownership or service handover                  | [Maintenance and handover](docs/operations/handover.md)                                                                                                                                               |

- Keep the root README concise and use [docs/index.md](docs/index.md) for navigation. Update links and the index when adding, moving or removing documentation.
- Separate committee instructions from technical references. Link to the canonical procedure or contract rather than duplicating detailed information.
- When documentation and implementation disagree, verify against the source and tests. Record unresolved discrepancies in [review notes](docs/operations/review-notes.md); do not invent details or silently resolve uncertainty.
- Keep module-specific instructions in `modules/cms/README.md` and fixture-specific instructions in `tests/fixtures/README.md`. Update those files when their respective contracts change.
- Retain historical notes as historical evidence, not current operational instructions. Do not add secrets, private configuration values or personal information to documentation.

## Astro documentation

Full documentation: https://docs.astro.build

Consult the relevant official guides before working on framework-specific changes:

- [Adding pages, dynamic routes or middleware](https://docs.astro.build/en/guides/routing/)
- [Working with Astro components](https://docs.astro.build/en/basics/astro-components/)
- [Using React, Vue, Svelte or other framework components](https://docs.astro.build/en/guides/framework-components/)
- [Adding or managing content](https://docs.astro.build/en/guides/content-collections/)
- [Adding styles or using Tailwind](https://docs.astro.build/en/guides/styling/)
- [Supporting multiple languages](https://docs.astro.build/en/guides/internationalization/)
