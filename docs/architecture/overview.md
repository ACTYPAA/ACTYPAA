# Architecture and repository layout

For developers and technical maintainers. The root README describes the project and stack; this guide maps its code and data boundaries.

## Project layout

```text
modules/cms/           Portable CMS/MCP source module (private; not a submodule yet)
  lib/                 Markdown, validation primitives, recovery and reconciliation
  react/               Shared administration shell, editors and media UI
  services/            Shared HTTP/MCP content publishing
  worker/              GitHub, API, media, settings and MCP implementations
  tests/               Host-independent synthetic-host tests
src/
  cms/                 ACTYPAA CMS config, editorial fields and host React extensions
  components/admin/    Subscriber admin and compatibility adapters
  components/programme/ ACTYPAA convention programme
  content/             Events and Fundraising Markdown
  data/                Site Settings and programme JSON
  lib/                 ACTYPAA schemas, convention logic and compatibility adapters
  pages/               Public Astro pages and admin mount
  content.config.ts    Public Astro content collection definitions
worker/
  index.js             Host routing, assets and subscriber APIs (Resend / Turnstile)
  cms-host.js          Mount portable platform with host configuration/authentication
  settings/dependency.js ACTYPAA cross-document programme validation hook
  revision.js          Host build-info revision loader
  cms/, media/, settings/ Compatibility adapters; programme logic remains host-owned
public/                Static images, icons and other assets
tests/                 Host integration tests and browser/build regression suites
docs/                  Audience-specific project documentation
.dev.vars.example      Local development configuration template
```

## Administration and data flow

The React application at `/admin/` contains Dashboard, Subscribers, Events, Fundraising, Media Library and Site Settings. Convention Programme remains inactive. Subscriber signup uses Cloudflare Turnstile and the server-side Resend Contacts API; listing and exports use the configured Resend Segment. See [subscription reference](../reference/subscriptions.md) for setup, status semantics and the one-time R2 migration. Content operations use the standalone Worker and GitHub Contents API; no content is stored in R2. Astro remains static; draft filtering and existing fields are unchanged. Both collections now accept optional `imageAlt` text for featured images.

## Content collections

Events and fundraising entries are Markdown files under `src/content/events/` and `src/content/fundraising/`. Their metadata is validated against the schemas in `src/content.config.ts`.

The admin CMS exposes those fields through forms, so committee editors do not have to edit Markdown frontmatter or Git files themselves.

## Programme ownership

The programme currently uses structured JSON with a React interface. Programme editing is not yet available through the custom CMS.

## Settings source of truth

**Site Settings** edits one structured document: **`src/data/site.json`**. The approved fields are shared by the React form, Worker Zod validation and Astro build through `src/lib/settings.js`. There is no database, R2 object or runtime settings fetch for public pages. `src/data/site.ts` validates the checked-out JSON once during a build and exports it to the public templates. This is the sole editable source for these values.

## Related documentation

- [Portable CMS/MCP module](cms-module.md)
- [Media storage and optimisation](media.md)
- [Programme constraints](programme.md)
- [Subscription API and provider](../reference/subscriptions.md)
- [Deployment](../operations/deployment.md)

[Documentation index](../index.md)
