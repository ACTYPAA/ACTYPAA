# CMS/MCP platform — extraction preparation

This directory is a private, source-consumed module, version `0.1.0`. It is not a separate repository, Git submodule or published npm package. Its implementation imports only files inside this directory and declared packages. ACTYPAA is one host; it is not a built-in configuration.

## Ownership

```text
modules/cms/
  config.js                Validated, explicit host content configuration
  security.js              Access JWT verification and human identity checks
  worker.js                createCmsPlatform: authenticated request mounting
  services/content.js      Shared HTTP/MCP validation and content publishing
  worker/
    cms/                   GitHub App provider, Markdown documents, HTTP and MCP interfaces
    media/                 Media repository operations, validation, Wasm decoder and reference scans
    settings/              Schema-injected settings API/provider and atomic dependency validation
    http.js                Bounded JSON reads
  lib/                     Markdown safety, slugs, image checks, recovery and reconciliation
  react/                   Admin shell, editors, pickers, dashboard and deployment status
  tests/                   Host-independent tests using a synthetic documentation site
  package.json             Private version, exports and dependency ownership
```

The host owns public templates, assets, branding/theme variables, SEO, content and settings schemas, settings field definitions, programme data/validation, subscriber signup/admin/exports, R2 bindings, production configuration, Access policy values and build/deployment wiring. Subscriber code is not part of this module. The shell accepts an ordinary React navigation extension for it. Programme checks are a host cross-document validation callback and a host React review component, not CMS domain logic.

## Public integration

`config.js` exports `defineCmsConfig(value)`. Configuration version 1 requires:

- `id`, `name`, `icon`, `locale`, `timeZone` and a device-storage `recoveryPrefix` chosen by the host.
- `collections`: identifier → `{ label, path, schema, fields, dateField? }`. `schema` is the complete Zod metadata schema; `fields` contains the additional editorial inputs (`key`, `label`, optional `type`, `required`, `currency`). The shared Markdown document envelope is `{ metadata, body }`. The current editor assumes the established common fields `title`, `description`, `published`, `draft`, optional `image`/`imageAlt`.
- `extensions`: optional `{ id, label }[]` navigation descriptors; rendering stays in the host React configuration.
- `placeholders`: optional `{ id, label }[]` inactive navigation entries, validated in the same namespace.
- `settings`: `{ path, schema }`, a single structured JSON document.
- `media`: `{ path, url }`, the exact repository directory and public URL prefix. The managed `_media.json` manifest is in that directory.
- `mcp`: `{ name, version, metadataDescription }`, describing the host's actual collections.

Paths are validated, traversal/hidden segments are rejected, and configured writable areas must not overlap. Collection identifiers, paths, identity lists and repository credentials have no site defaults. Configuration descriptors are frozen; Zod schemas remain owned by the host. Use `defineCmsConfig`/the runtime factory rather than constructing an unvalidated low-level provider.

`worker.js` exports `ContentError` for safe host-hook validation/conflict errors, and `createCmsPlatform({ config, authorise, settingsDependency?, settingsWriteOptions?, revision? })`:

```js
const platform = createCmsPlatform({
  config: hostContentConfig,
  authorise: hostAccessAuthorise,
  settingsDependency: hostSettingsDependency,
  settingsWriteOptions: hostExtraWriteOptionSchemas,
  revision: readHostBuildRevision,
});

// Host Worker retains its subscriber, asset and administrative page routing.
if (platform.matches(request)) return platform.handle(request, env);
```

`matches` recognises `/api/admin/content/*`, `/api/admin/media/*`, `/api/admin/settings` and `/mcp`. `handle` returns `null` for unmounted routes. Ordinary CMS requests require `authorise(request, env, true)`; authentication is not inferred from a header's presence. The host must still protect its `/admin/` page and enforce its subscriber API policy. MCP calls the same authorisation callback with its dedicated audience and `cms=true`; both routes require a signed human email identity, with no local bypass. Low-level handlers/providers are internal services, not standalone unauthenticated HTTP entrypoints.

`services(env)` returns the configured content, settings and media services. Content provider/token/document/ancestry caches are scoped by both environment and configuration. Both HTTP saves and MCP tools call `services/content.js`; no second MCP publishing implementation exists. MCP keeps its existing read/draft/publish scopes, current-file SHA check, draft defaults and explicit approval instructions.

`security.js` exports `createAccessAuthorizer` and `verifyAdminToken`. The authorizer validates RS256 signatures against configured Access JWKS, issuer, audience, required expiry/issued-at/subject claims and (for CMS) a human email identity. Cloudflare Access supplies the email policies for browser administrators and MCP operators; the Worker does not maintain a second allowlist. There is no CMS development bypass. MCP uses its dedicated audience, never the browser audience. All Access-authorised MCP operators receive the configured Worker role. A reusable Access policy can govern both applications if the same identities should have both types of access. Its Origin, HTTPS, resource URL and permission checks remain independent. The host may retain a separate local-only policy for subscriber development; that policy must not bypass `cms=true` verification.

### Cross-document settings checks

The optional settings dependency is a small trusted host object:

- `changed(beforeSettings, afterSettings)` determines whether the dependency snapshot is needed.
- `load(github, ref)` returns additional read-only editor context. `errorRecord` is a safe error response if loading fails.
- `validate(github, parentCommit, currentSettings, proposedSettings, options)` checks the reviewed dependency revision and cross-document rules, throwing a safe validation/conflict error on failure.

The generic settings service reads both settings and dependency data at one parent commit, checks the current settings SHA and uses a non-forced Git ref update. The callback cannot silently switch the settings write path. Concurrent branch changes fail rather than publishing an unchecked combination. Optional write options are strict Zod fields supplied through `settingsWriteOptions`; the request cannot supply repository paths. Without a dependency, the existing optimistic Contents API write is used.

### React integration

`react/index.ts` exports `CmsAdmin`, individual editor/picker/status components, `CmsContext` and the `CmsUiConfig`/editor field types. The host supplies configuration through `<CmsAdmin config={uiConfig} />`, or `CmsContext` around individual editors.

The UI configuration supplies collection schemas/fields and optional per-collection `Preview` components; branded shell copy; navigation `extensions` (`{ id, label, render }`) and `placeholders` (`{ id, label }`); and settings `sections`, `introduction`, `editingHelp`, `summary`, `Review`, `readContext`, `review` and `saveOptions`. `review` returns `{ changed, blocked, issues, advisory }`. A host without cross-document checks can return `{ changed: false, blocked: false, issues: [], advisory: false }`, use an empty `Review`, preserve context unchanged and return no additional save options. This is a set of direct callbacks, not a plugin registry.

Settings recovery/reconciliation currently supports a versioned document with two-level groups of string-valued fields, matching the existing settings editor. Recovery helpers require the host schema and storage key; they never load a host file themselves. Text, multiline values, optional blanks, baseline SHA and explicit conflict choices retain the existing behaviour. Host namespace keys preserve existing recovery copies across this move.

The module supplies component layout CSS via `react/admin.css` / `styles.css`. All platform-owned classes use the `cms-` namespace: `.cms-admin`, `.cms-body`, `.cms-shell`, `.cms-heading`, `.cms-card`, `.cms-brand-icon`, etc. Do not use the old `.subscriber-admin`/`.admin-*` classes for the platform. The host supplies global typography, colour variables and optional `.cms-prose` preview styling; the public `.content-prose` class stays host-owned. Selectors are CMS-scoped and do not style unrelated host controls. Public ACTYPAA styles remain in the host.

Subscriber count/avatar/export/footer rules live exclusively in ACTYPAA's `src/components/admin/subscriber.css`, alongside its `.subscriber-admin` component. That host extension may use generic `cms-` layout classes while retaining its own `subscriber-` styling. Rendering and bundling of source TSX are performed by the host's React-capable build; the package has no Astro import/runtime dependency.

### Navigation integrity

Navigation selects stable identifiers, never translated/display labels. Built-ins are **`dashboard` → Dashboard**, **`media-library` → Media Library**, and **`site-settings` → Site Settings**. Identifiers **`media`** and **`settings`** are also reserved aliases. Collection dictionary keys and extension/placeholder `id` values must be unique lowercase ASCII identifiers (letters, digits and hyphens, starting with a letter).

`defineCmsConfig()` validates collections, extensions and placeholders together. React mounting repeats the same validation for the UI descriptors, so adding an unvalidated UI extension cannot shadow a module. Labels must be nonempty and unique across built-ins, collections, extensions and placeholders; collision detection uses Unicode compatibility normalization, case-insensitive comparison and collapsed/trimmed whitespace. `" Media   Library "` conflicts with `"Media Library"`. Invalid configurations throw an actionable error naming the conflicting identifier/label before request handling or navigation rendering.

For example, ACTYPAA declares `{ id: "subscribers", label: "Subscribers" }` in its host configuration, then resolves it through the typed component registry in `src/cms/admin.tsx` and `src/cms/extension-registry.ts`. Unregistered IDs fail early; only the host owns this component registry. See the host `CMS.md` registration example. Renaming that label does not change its active navigation identity. JavaScript objects cannot represent two identical collection keys; duplicate extension IDs, extension/collection collisions and duplicate collection labels are explicitly rejected.

## Environment and build contract

The host passes the Worker environment explicitly. The unchanged GitHub bindings are `GITHUB_APP_ID`, `GITHUB_INSTALLATION_ID`, `GITHUB_PRIVATE_KEY`, `GITHUB_OWNER`, `GITHUB_REPO`, `GITHUB_BRANCH`, and optional `GITHUB_DEPLOYMENT_CHECK`. The App is repository-scoped with Contents read/write; optional check-run reading uses the existing separate check permission flow. Do not send secrets to the React configuration.

Access bindings remain `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD`; MCP additionally uses `CMS_PLUGIN_ACCESS_AUD`, `CMS_PLUGIN_ROLE`, `CMS_PLUGIN_RESOURCE`. They are host deployment values, absent from the module. The host owns OAuth/Access discovery mounting and public asset binding. The `revision(request, env)` callback returns the validated live commit SHA or `null`; ACTYPAA reads its static `/build-info.json`. R2 is not required, read or written by module operations.

## Independent installation and dependency ownership

The package has its own **`package-lock.json`**, with the existing host-locked versions preserved. Runtime dependencies belong in `dependencies`; React/ReactDOM are peers supplied by consumers and also development dependencies for standalone verification. TypeScript and React types are development dependencies. The media compatibility update additionally declares `@jsquash/webp@1.5.0` for a lazy browser encoder fallback; it is not imported by the Worker. The independent lock contains no Astro, host source paths, workspaces or local package links.

From an independent checkout of this directory:

```sh
npm ci
npm run verify
npm run verify:isolated
```

From the current host checkout:

```sh
npm ci --prefix modules/cms
npm run verify --prefix modules/cms
npm run verify:isolated --prefix modules/cms
npm run verify
```

Package verification first checks that all declared runtime, development and peer packages exist in this package's own `node_modules`; it fails instead of silently using ancestor dependencies. Then it runs portable tests and its own Astro-independent React type check. `verify:isolated` copies only the package (excluding installed dependencies and Git metadata) into a fresh OS temporary directory, clears Node search/preload overrides, performs **`npm ci`**, and verifies that copy. The temporary copy is removed even on failure. It does not copy ACTYPAA source or host-installed dependencies.

Use `npm ci` for reproducible checks. When intentionally changing dependencies, update `package.json` and this package's lock together using npm in this directory, review version changes, and run isolated verification. Do not copy the host lockfile as a maintained workflow. The initial independent graph was seeded from existing host resolutions to avoid upgrades, then npm pruned host-only packages. Root `package-lock.json` is unchanged and still owns the host application. Optional browser tools remain host test tools, not new runtime dependencies of this package.

The host still source-consumes the module and supplies its own matching packages; it need not install the nested package to build. If both installs exist, ACTYPAA's Vite integration explicitly deduplicates `react`, `react-dom` and `zod`, retaining one browser React runtime/schema library. The in-place installation plus host regression/build/browser checks cover this case. Wasm decoding continues using the existing Photon workerd entrypoint; use the host Wrangler dry-run to verify the actual Worker bundle. Source compilation, the existing GitHub/Cloudflare model and compatible toolchain/peer versions remain integration requirements.

## Continuous integration

- **Standalone template:** `.github/workflows/ci.yml` inside this package. In a future repository it becomes the root workflow unchanged. It checks out the package, uses Node 22 and its own npm lock cache, runs `npm ci`, package verification and the isolated-copy check. It has read-only repository permissions and requires no host configuration, GitHub App secrets, production bindings or ACTYPAA paths.
- **Current ACTYPAA workflow:** the host `.github/workflows/ci.yml` has a separate CMS job that runs `verify:isolated` with the module lock cache, independently of the existing host install/check/test/build job. The CMS job installs only a temporary package copy. Nested workflows are not executed by GitHub while the module remains under `modules/cms`; the host job provides coverage now.
- Package tests guard lock/dependency declarations, portable workflow commands, import boundaries and navigation/CSS naming. Root integration tests guard ACTYPAA extension descriptors and the host CI mount. GitHub Actions execution itself must still run on a PR/push; local checks exercise the same package commands without pushing changes.

## Tests and extraction plan

After `npm ci`, run `npm run verify` in this directory for local dependency checks, portable tests and a React TypeScript check using its own Astro-independent `tsconfig.json`. The host's `npm run verify` includes them alongside host integration tests, Astro diagnostics and the public production build. Tests use a synthetic `articles` collection, different settings groups, different repository/media paths and different identities; they also assert that source imports do not escape this directory. Root deterministic tests use dedicated fixtures for ACTYPAA schemas/settings/programme data; separate read-only production validation checks actual document contracts without editorial expectations. Root tests also verify host routing, MCP audience separation, subscriber behaviour, programme bounds, media operations and deployment ancestry. Missing GitHub collection directories are empty only after a complete repository-tree read confirms their absence; repository/branch failures remain visible.

Future extraction should:

1. Keep this directory's source, manifest, tests and docs together; retain the independent lockfile, portable CI template, tests and React type check; decide whether the host browser harness should become a separate package-level harness.
2. Review and freeze the version-1 configuration, recovery, route and service contracts. Keep common metadata, settings shape, fixed administrative route mounts and resource limits explicit rather than claiming arbitrary CMS compatibility.
3. Create the independent repository only when authorised; move this directory there, then pin its reviewed revision as a Git submodule in each host.
4. Update the host integration imports to the chosen submodule path/package exports; remove or retain deliberate compatibility shims. Do not move host content, programme logic, subscribers or production secrets into it.
5. Install its declared dependencies/React peers with the host build, include the module in TypeScript checks, and run portable tests plus each host's full integration/build/Worker bundle checks before upgrading the pinned revision.

Remaining coupling is intentional: the GitHub/Cloudflare deployment model, current content envelope, two-level settings editor, fixed API mount URLs, shared CSS-variable names and source compilation. ACTYPAA's old `worker/{cms,media,settings}` and `src/components/admin` imports remain thin host adapters for current tests/callers; new integrations should use the module entrypoints. Dependency locking/CI, CSS namespacing and navigation integrity are now implemented. No repository, submodule, remote, deployment or production configuration was created or changed. Remaining extraction decisions include package/repository ownership, release/versioning policy, migration of legacy host import adapters, a standalone browser/Worker harness, and pinning/updating the authorised future submodule revision.


### Browser image encoder

`react/media-client.ts` prefers native WebP and lazily imports `react/webp-encoder.ts` when canvas returns PNG/null or cannot encode. `@jsquash/webp` owns the Wasm codec; `wasm-feature-detect` is its transitive dependency. Both package lockfiles track this addition without upgrading existing entries. Consumers must bundle the `*.wasm?url` imports as same-origin static assets (Vite/Astro do so), serve Wasm with `application/wasm`, and retain the existing input/output limits and independent server validation. No encoder or browser code is added to the Worker graph.

A restrictive admin CSP needs the narrow `wasm-unsafe-eval` permission for compilation, alongside existing module/asset and inline-bootstrap allowances; JavaScript `unsafe-eval`, a CDN and cross-origin isolation are unnecessary. The module does not modify CSP headers. Codec initialization is cached, failed initialization can retry, and compatible clean WebP input avoids another encode. See host `CMS.md` for limits and browser regression coverage.
