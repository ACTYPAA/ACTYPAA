# ACTYPAA Website

Website and convention information hub for **ACT Young People in Alcoholics Anonymous (ACTYPAA)**, built with Astro, React and Cloudflare.

The project is designed to provide a straightforward experience for visitors and committee members while keeping hosting and ongoing infrastructure maintenance minimal. The public-facing website is primarily statically generated. Interactive functionality runs only where it is needed, and authorised editors can manage content through a custom administration interface without working directly with Git.

> **Project status:** Under development for the planned ACTYPAA convention. Programme sessions, dates, fundraising examples and other placeholder content are not official event announcements unless confirmed by the committee.

## Features

### Public website

- Responsive ACTYPAA homepage and convention information
- Searchable, filterable React convention programme with locally saved favourite sessions
- Events and fundraising listings with individual Markdown-based pages
- Signup form for convention updates
- Custom 404 page and consistent site-wide branding

### Administration

- Unified React admin dashboard at `/admin/`
- Subscriber listing, search and CSV/JSON exports, backed by Resend Contacts
- Custom Events and Fundraising CMS with post creation, editing, drafts, publishing and deletion
- Markdown editor with preview, metadata fields and generated URL slugs
- GitHub-backed content publishing with file SHA conflict detection
- Cloudflare Access protection and server-side CMS authorisation

The Media Library supports uploading, previewing, describing and selecting artwork within Events and Fundraising. Site Settings now manages approved public text, convention/contact details, social links and the footer note. Convention Programme remains a planned extension.

## Technology

| Area                      | Technology                                               |
| ------------------------- | -------------------------------------------------------- |
| Public website            | [Astro](https://astro.build/)                            |
| Interactive interfaces    | React and TypeScript                                     |
| Content                   | Markdown, Astro content collections and JSON             |
| Hosting and APIs          | Cloudflare Workers and static assets                     |
| Subscriber storage        | Resend Contacts API and Segments                         |
| Editorial source of truth | GitHub repository                                        |
| CMS publishing            | Cloudflare Worker + GitHub App + GitHub Contents API     |
| Access control            | Cloudflare Access with additional server-side CMS checks |
| Validation                | Zod                                                      |

The public website does not require WordPress, PHP or a relational database. Content edits are committed to GitHub and become public after the existing Cloudflare deployment pipeline successfully builds the updated site.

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
CMS.md                 CMS setup, operations and module integration
SUBSCRIBERS.md         Subscriber system setup and operations
.dev.vars.example      Local development configuration template
```

Independent CMS installation/verification (`npm ci --prefix modules/cms`, `npm run verify:isolated --prefix modules/cms`), navigation constraints, CI and the future extraction plan are documented in [modules/cms/README.md](modules/cms/README.md). The module has no imports from the host’s `src/` directory; ACTYPAA supplies its schemas, paths, branding, subscriber navigation extension and programme checks. Existing URLs, content formats and production configuration are preserved.

## Getting started

### Requirements

- Node.js and npm compatible with the versions required by `package.json`
- Git
- A local clone of this repository
- Wrangler/Cloudflare access for testing Worker-backed functionality

Install dependencies:

```bash
npm ci
```

Start Astro's development server:

```bash
npm run dev
```

Use the local URL reported by Astro (normally `http://localhost:4321`). Public, statically generated pages can be developed without production GitHub App credentials.

### Validation

```bash
npm test
npm run check
npm run build
npx wrangler deploy --dry-run
```

`npm run check` runs Astro diagnostics. `npm run build` creates a production build, and Wrangler's dry run validates deployment packaging without publishing it. The automated tests do not replace testing real Cloudflare Access authentication or live GitHub operations.

## Content and publishing

Events and fundraising entries are Markdown files under `src/content/events/` and `src/content/fundraising/`. Their metadata is validated against the schemas in `src/content.config.ts`.

The admin CMS exposes those fields through forms, so committee editors do not have to edit Markdown frontmatter or Git files themselves.

1. Open the Access-protected `/admin/` interface.
2. Select **Events** or **Fundraising**.
3. Create or edit a post, including its metadata and Markdown body.
4. Choose **Save draft** or **Publish**.
5. The Worker validates the submission and commits the file to the configured GitHub branch.
6. The existing Cloudflare Git integration builds and deploys the changed public website.

**Save draft** writes `draft: true` and keeps the post excluded from public listings and generated post pages after deployment. **Publish** writes `draft: false`. A successful CMS save means the GitHub commit succeeded; it does **not** mean that the new website build is already live. Publication dates are metadata, not a scheduled publishing mechanism.

The programme currently uses structured JSON with a React interface. Programme editing is not yet available through the custom CMS.

## Cloudflare and GitHub configuration

The deployed system combines Cloudflare Workers, Resend Contacts, Cloudflare Turnstile, Cloudflare Access and a GitHub App. **Never commit real credentials, private keys or `.dev.vars` files.**

The CMS requires the following Worker configuration:

| Setting                  | Purpose                                                        |
| ------------------------ | -------------------------------------------------------------- |
| `GITHUB_APP_ID`          | GitHub App identifier                                          |
| `GITHUB_INSTALLATION_ID` | Installation identifier                                        |
| `GITHUB_PRIVATE_KEY`     | Private key in PKCS#8 PEM format; store as an encrypted secret |
| `GITHUB_OWNER`           | Repository owner                                               |
| `GITHUB_REPO`            | Repository name                                                |
| `GITHUB_BRANCH`          | Branch used by the public deployment                           |
| `ACCESS_TEAM_DOMAIN`     | Existing Cloudflare Access team hostname                       |
| `ACCESS_AUD`             | Existing Cloudflare Access application audience                |

The GitHub App must be installed only on the intended ACTYPAA repository, with **Repository contents: Read and write** and the automatically provided Metadata permission. The browser CMS and MCP use Cloudflare Access email policies as their sole administrator/operator allowlist. They retain separate application audiences. Attach the same reusable Allow policy to both applications if all browser administrators should also have MCP access. CMS and MCP requests still require a valid signed Access assertion with a human email identity. `LOCAL_ADMIN=true` is **not** an authentication bypass for CMS APIs.

The Access application must cover `/admin`, `/admin/*`, `/api/admin` and `/api/admin/*` on every hostname where administration is exposed, including any enabled `workers.dev` address. Verify the deployed rules with both authorised and unauthorised identities. The Worker also validates CMS requests independently.

For the complete GitHub App setup, security model, API contracts, troubleshooting and deployment verification, see **[CMS.md](CMS.md)**.

For Turnstile and Resend configuration, R2 migration, subscriber signup and export behaviour, see **[SUBSCRIBERS.md](SUBSCRIBERS.md)**.

## Security and privacy

- Access to administrative pages and endpoints is restricted through Cloudflare Access.
- CMS API requests additionally verify the Access JWT signature, issuer, audience, lifetime and human email identity; Cloudflare Access manages administrator and MCP operator eligibility.
- GitHub App credentials remain server-side; installation tokens are never sent to the browser.
- Content operations are restricted to the supported collections and validated filenames.
- The CMS uses validation, Markdown safety checks and GitHub SHA checks to prevent unsafe content writes and inadvertent overwrites.
- Subscriber names and email addresses are personal information. Resend records, legacy R2 backups, exports and administrative access should remain private and limited to authorised committee members.
- Avoid uploading or publishing identifying information about AA members without appropriate permission and consideration of anonymity.

## Deployment

The project uses an existing Cloudflare deployment pipeline connected to GitHub. Deployments rebuild the public Astro output when changes are committed to the configured branch. The exact external Cloudflare dashboard build settings are not stored in the supplied CMS diff and should be verified in the Cloudflare project configuration.

Cloudflare routing settings, including `workers_dev` and custom `404-page` handling, should remain in the project's Wrangler configuration so that deployments do not reset dashboard-only changes.

Before enabling production CMS publishing, test creation, editing, draft exclusion, publication, deletion and GitHub conflict handling against an isolated repository or staging branch. Then confirm the resulting public pages and the admin API access policies.

## Maintenance and handover

This website is intended to be maintainable by future ACTYPAA service members, even if they are not developers. Keep repository ownership, GitHub App installation, Cloudflare access and domain registration under appropriate organisational control with more than one trusted administrator able to recover access.

Routine editorial updates should happen in the CMS. Technical maintenance should include dependency updates, automated checks, reviewing access permissions, verifying backups/recovery access to Git history and periodically testing the publishing workflow. Existing live public content can continue to be served even if the CMS is temporarily unavailable.

## Media management

Use **Media Library** in admin or **Choose or upload image** inside a post. Upload JPEG, PNG or WebP artwork, review the optimised preview, give it a name/description, and upload explicitly. Images are stored as WebP under `public/uploads/` with repository-backed metadata, and become publicly available after deployment. No GitHub interaction is required for editors.

Native canvas WebP encoding has a lazily loaded Wasm fallback for browsers such as iOS Safari/Chrome that return PNG. Compliant clean WebP images are reused without re-encoding. Source files are limited to 12 MiB and 24 million pixels; output is limited to 2000px per side and 750 KiB. SVG, HTML, GIF and animated images are excluded. The server independently decodes pixels using a Worker-only Wasm dependency. Media selection preserves post edits, supports per-use alt text and ordinary Markdown insertion, and blocks deletion of images referenced by saved Events/Fundraising drafts or published files. Existing posts remain compatible; `imageAlt` is optional.

Existing GitHub App/Access configuration is reused without new secrets or bindings. Custom build watch filters must include `public/uploads/`. The library has a 200-image / 50 MiB current-file cap; Git history still grows after deletion. Check Worker CPU/subrequest allowances for decoding and scans. See [CMS.md](CMS.md#media-library) for API contracts, permissions, limits, concurrency and deployment details. `npm test` includes media validation/provider tests; optional `npm run test:media:browser` exercises both editors with real image optimisation and simulated repository writes (Playwright setup is documented in CMS.md).

## Site Settings

Committee members can edit **Site Settings** in admin, review the before/after changes, and explicitly save/publish one GitHub-backed document at `src/data/site.json`. It supplies the homepage, shared header/footer, convention/contact pages and subscription introduction at build time. Unconfirmed dates, venues and optional public links can stay blank. Layout, AA identity/Tradition statements, consent wording, copyright and technical configuration remain protected in source code.

The editor provides field validation, local recovery with field-by-field reconciliation against newer repository settings and commit/deployment tracking. A commit is not proof that changes are live; the existing deployment pipeline must succeed. No new dependencies, secrets, bindings or permissions are required. Custom build watch filters must include `src/data/site.json`. Page-specific metadata and individual programme sessions remain source maintained. Overall convention dates come from Site Settings across the homepage, convention page and programme. Official sessions outside confirmed dates or opening/closing times block publication; session endings must be later on the same day, and unconfirmed times add no restrictions; example sessions remain explicitly illustrative and require acknowledgement when dates differ. See [CMS.md](CMS.md#site-settings) for editable fields, API/security details, recovery and testing.

Run `npm test`, `npm run check` and `npm run build` for normal validation; `npm run test:settings:build` checks actual public rendering and restores its temporary settings changes. An optional `npm run test:settings:browser` suite covers the editing workflow with simulated repository writes.

## Further documentation

- [CMS.md](CMS.md): Custom React CMS, GitHub App setup, API and security
- [SEO.md](SEO.md): Public metadata, indexing, event structured data and post-deployment checks
- [SUBSCRIBERS.md](SUBSCRIBERS.md): Signup, Turnstile, Resend, R2 migration and subscriber administration
- [Astro documentation](https://docs.astro.build/)
- [Cloudflare Workers documentation](https://developers.cloudflare.com/workers/)

## About ACTYPAA

ACTYPAA stands for **ACT Young People in Alcoholics Anonymous**. The site supports communication, fellowship, service and convention planning. Content is managed by the committee and should remain consistent with the principles and Traditions of Alcoholics Anonymous.


Automated tests use [dedicated fixtures](tests/fixtures/README.md), not editable production examples. Browser/public build tests create disposable fixture checkouts; they never rewrite genuine CMS content. The separate production-content test validates current schemas, structure and programme constraints without fixed editorial expectations, including support for empty collections.
