# CMS/MCP platform — phase one boundary

This directory is a private, source-consumed module, version `0.1.0`. It is not a separate repository, Git submodule or published npm package. Its implementation imports only files inside this directory and declared packages. ACTYPAA is one host; it is not a built-in configuration.

## Ownership

```text
modules/cms/
  config.js                Validated, explicit host content configuration
  security.js              Access JWT verification and identity allowlisting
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
- `settings`: `{ path, schema }`, a single structured JSON document.
- `media`: `{ path, url }`, the exact repository directory and public URL prefix. The managed `_media.json` manifest is in that directory.
- `mcp`: `{ name, version, metadataDescription }`, describing the host's actual collections.

Paths are validated, traversal/hidden segments are rejected, and configured writable areas must not overlap. Collection identifiers, paths, identity lists and repository credentials have no site defaults. Configuration descriptors are frozen; Zod schemas remain owned by the host. Use `defineCmsConfig`/the runtime factory rather than constructing an unvalidated low-level provider.

`worker.js` exports `ContentError` for safe host-hook validation/conflict errors, and `createCmsPlatform({ config, authorise, isAllowedEmail, settingsDependency?, settingsWriteOptions?, revision? })`:

```js
const platform = createCmsPlatform({
  config: hostContentConfig,
  authorise: hostAccessAuthorise,
  isAllowedEmail: hostIdentityAllowlist,
  settingsDependency: hostSettingsDependency,
  settingsWriteOptions: hostExtraWriteOptionSchemas,
  revision: readHostBuildRevision,
});

// Host Worker retains its subscriber, asset and administrative page routing.
if (platform.matches(request)) return platform.handle(request, env);
```

`matches` recognises `/api/admin/content/*`, `/api/admin/media/*`, `/api/admin/settings` and `/mcp`. `handle` returns `null` for unmounted routes. Ordinary CMS requests require `authorise(request, env, true)`; authentication is not inferred from a header's presence. The host must still protect its `/admin/` page and enforce its subscriber API policy. Low-level handlers/providers are internal services, not standalone unauthenticated HTTP entrypoints.

`services(env)` returns the configured content, settings and media services. Content provider/token/document/ancestry caches are scoped by both environment and configuration. Both HTTP saves and MCP tools call `services/content.js`; no second MCP publishing implementation exists. MCP keeps its existing read/draft/publish scopes, current-file SHA check, draft defaults and explicit approval instructions.

`security.js` exports `createAccessAuthorizer`, `verifyAdminToken` and `isAllowedEmail`. The authorizer validates RS256 signatures against configured Access JWKS, issuer, audience, required expiry/issued-at/subject claims and (for CMS) the explicit administrator allowlist. There is no CMS development bypass. MCP uses its dedicated audience and configured operator identity, never the browser audience. Its Origin, HTTPS, resource URL and permission checks remain independent. The host may retain a separate local-only policy for subscriber development; that policy must not bypass `cms=true` verification.

### Cross-document settings checks

The optional settings dependency is a small trusted host object:

- `changed(beforeSettings, afterSettings)` determines whether the dependency snapshot is needed.
- `load(github, ref)` returns additional read-only editor context. `errorRecord` is a safe error response if loading fails.
- `validate(github, parentCommit, currentSettings, proposedSettings, options)` checks the reviewed dependency revision and cross-document rules, throwing a safe validation/conflict error on failure.

The generic settings service reads both settings and dependency data at one parent commit, checks the current settings SHA and uses a non-forced Git ref update. The callback cannot silently switch the settings write path. Concurrent branch changes fail rather than publishing an unchecked combination. Optional write options are strict Zod fields supplied through `settingsWriteOptions`; the request cannot supply repository paths. Without a dependency, the existing optimistic Contents API write is used.

### React integration

`react/index.ts` exports `CmsAdmin`, individual editor/picker/status components, `CmsContext` and the `CmsUiConfig`/editor field types. The host supplies configuration through `<CmsAdmin config={uiConfig} />`, or `CmsContext` around individual editors.

The UI configuration supplies collection schemas/fields and optional per-collection `Preview` components; branded shell copy; optional navigation `extensions` and `placeholders`; and settings `sections`, `introduction`, `editingHelp`, `summary`, `Review`, `readContext`, `review` and `saveOptions`. `review` returns `{ changed, blocked, issues, advisory }`. A host without cross-document checks can return `{ changed: false, blocked: false, issues: [], advisory: false }`, use an empty `Review`, preserve context unchanged and return no additional save options. This is a set of direct callbacks, not a plugin registry.

Settings recovery/reconciliation currently supports a versioned document with two-level groups of string-valued fields, matching the existing settings editor. Recovery helpers require the host schema and storage key; they never load a host file themselves. Text, multiline values, optional blanks, baseline SHA and explicit conflict choices retain the existing behaviour. Host namespace keys preserve existing recovery copies across this move.

The module supplies component layout CSS via `react/admin.css` / `styles.css`; the host supplies global typography, colour variables and optional prose CSS for Markdown preview. The legacy `.subscriber-admin` CSS scope remains for compatibility; it contains shared shell/form layout, not subscriber behaviour. Public ACTYPAA styles remain in the host. Rendering and bundling of source TSX are performed by the host's React-capable build; the module has no Astro import/runtime dependency.

## Environment and build contract

The host passes the Worker environment explicitly. The unchanged GitHub bindings are `GITHUB_APP_ID`, `GITHUB_INSTALLATION_ID`, `GITHUB_PRIVATE_KEY`, `GITHUB_OWNER`, `GITHUB_REPO`, `GITHUB_BRANCH`, and optional `GITHUB_DEPLOYMENT_CHECK`. The App is repository-scoped with Contents read/write; optional check-run reading uses the existing separate check permission flow. Do not send secrets to the React configuration.

Access bindings remain `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`, `CMS_ADMIN_EMAILS`; MCP additionally uses `CMS_PLUGIN_ACCESS_AUD`, `CMS_PLUGIN_EMAIL`, `CMS_PLUGIN_ROLE`, `CMS_PLUGIN_RESOURCE`. They are host deployment values, absent from the module. The host owns OAuth/Access discovery mounting and public asset binding. The `revision(request, env)` callback returns the validated live commit SHA or `null`; ACTYPAA reads its static `/build-info.json`. R2 is not required, read or written by module operations.

The package manifest records existing library ownership and React peer dependencies. No dependency was added to the application. In this phase the root installation supplies those packages; a future extraction must choose local-package/workspace installation or matching host dependencies and record its own lockfile. Wasm media decoding still requires the Cloudflare Worker bundler to support the existing Photon workerd import. The module is source-consumed, not precompiled, and requires compatible Node/React/Zod/toolchain versions.

## Tests and extraction plan

Run `npm run verify` in this directory for portable tests and a React TypeScript check using the module’s own Astro-independent `tsconfig.json`. The host's `npm run verify` includes them alongside host integration tests, Astro diagnostics and the public production build. Tests use a synthetic `articles` collection, different settings groups, different repository/media paths and different identities; they also assert that source imports do not escape this directory. Existing root tests verify ACTYPAA schemas, real host routing, MCP audience separation, subscriber behaviour, programme bounds, media operations and deployment ancestry.

Future extraction should:

1. Keep this directory's source, manifest, tests and docs together; establish its independent CI/browser harness and dependency lockfile (portable tests and an independent React type check already live here).
2. Review and freeze the version-1 configuration, recovery, route and service contracts. Keep common metadata, settings shape, fixed administrative route mounts and resource limits explicit rather than claiming arbitrary CMS compatibility.
3. Create the independent repository only when authorised; move this directory there, then pin its reviewed revision as a Git submodule in each host.
4. Update the host integration imports to the chosen submodule path/package exports; remove or retain deliberate compatibility shims. Do not move host content, programme logic, subscribers or production secrets into it.
5. Install its declared dependencies/React peers with the host build, include the module in TypeScript checks, and run portable tests plus each host's full integration/build/Worker bundle checks before upgrading the pinned revision.

Remaining coupling is intentional: the GitHub/Cloudflare deployment model, current content envelope, two-level settings editor, fixed API mount URLs, shared CSS-variable names and source compilation. ACTYPAA's old `worker/{cms,media,settings}` and `src/components/admin` imports remain thin host adapters for current tests/callers; new integrations should use the module entrypoints. No repository, submodule, remote, deployment or production configuration was created or changed in phase one.
