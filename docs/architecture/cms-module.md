# Portable CMS/MCP module

For developers maintaining or extracting the reusable CMS. The repository remains the source of truth for implementation.

## Module boundary

The implementation now lives under `modules/cms/README.md` (repository file, not included in this archive), a private versioned source module. No separate repository or submodule has been created. The module imports no ACTYPAA `src/` files. Its configuration, Worker and React entrypoints and extraction plan are documented in that module README.

`src/cms/config.js` supplies the collections, metadata schemas, repository directories, settings schema, media directory/URL prefix, recovery namespace and MCP description. `src/cms/admin.tsx` composes the reusable React shell with ACTYPAA branding, field definitions, metadata previews, programme review and the host-owned SubscriberAdmin. Public pages/content/SEO and all convention date utilities/data remain in the host. Existing browser recovery keys are deliberately preserved.

`worker/index.js` continues routing public assets and subscriber requests and mounts the platform through `worker/cms-host.js`. Cloudflare Access policy values and GitHub repository/branch credentials remain host environment bindings. The shared verifier preserves signed claims/audience/expiry and allowlisting; the MCP audience remains separate. Subscriber-only local development policy never bypasses CMS/MCP verification. HTTP and MCP content actions share one configured publishing service/provider. Media reference scans use host collection paths, not a built-in Events/Fundraising list.

Convention settings cross-document validation remains in `worker/settings/dependency.js` and `worker/settings/programme.js`. The portable settings service owns exact-path writes, optimistic file SHA checks, snapshot commits and non-forced ref updates; the host callback owns programme rules, demonstration acknowledgement and reviewed programme SHA. No programme logic or subscriber operations were moved into the platform.

No new deployment variables, libraries, infrastructure, production configuration or public routes were introduced. The module now has an independent lockfile and isolated verification/portable CI; the host retains its own dependency installation. `npm run verify` includes the portable tests. Remaining phase-one constraints include the common Markdown metadata envelope, two-level settings groups, fixed admin/MCP mounts, shared CSS-variable contract and host build of module TSX. Legacy import adapters remain to preserve tests/callers and should be reviewed before final extraction. No live GitHub writes, commits, pushes or deployments were performed for this separation.

### Phase two: package, navigation and style integrity

The CMS is independently installable using `npm ci --prefix modules/cms`; `npm run verify --prefix modules/cms` checks local dependency ownership, portable tests and React types. `npm run verify:isolated --prefix modules/cms` creates a temporary copy without host sources or dependencies, installs from the module lock and verifies it. Both root and module lockfiles are maintained separately; no shared package versions were upgraded. React/ReactDOM remain peers with matching development installs; the host bundler deduplicates React/ReactDOM/Zod when both installs exist.

The host CI now includes an isolated CMS job. The portable `modules/cms/.github/workflows/ci.yml` template is ready to become a root workflow on future extraction. Neither workflow needs publishing secrets for verification. See the `modules/cms/README.md` (repository file, not included in this archive) for exact commands and lock maintenance.

All reusable CSS uses `cms-` classes, including `.cms-admin`, `.cms-shell`, `.cms-heading` and `.cms-brand-icon`. ACTYPAA's subscriber count, avatar, export and footer CSS stays in `src/components/admin/subscriber.css`, with `subscriber-` names. Public prose remains `.content-prose`; its shared host rules also style the CMS's `.cms-prose` preview. The change preserves the existing appearance and controls rather than adding a new theme.

Navigation descriptors are validated by `defineCmsConfig()` and again when mounting the React shell. Collections use their dictionary key; extensions and placeholders supply `{ id, label }` (the UI additionally supplies `render` for extensions). Built-in IDs `dashboard`, `media-library`, `site-settings`, plus `media`/`settings` aliases, are reserved. Built-in labels and all other labels must be unique after Unicode/case/whitespace normalization. The Subscribers extension is `subscribers`; human-readable labels can change without changing active identities. Invalid descriptors fail before a request or user interaction instead of silently selecting another module.

Standalone extraction still requires an authorised repository/submodule, release/upgrade policy and integration-path updates; a package-owned browser/Worker harness remains optional future work. Dependency locking, independent verification, CI templates and CSS/navigation boundaries are no longer blockers. No content, authentication, publishing or production infrastructure contracts changed in this phase.

### Registering a host administration extension

`src/cms/admin.tsx` resolves configured extension IDs using the typed host registry in `src/cms/extension-registry.ts`. `SubscriberAdmin` is registered only as `subscribers`; there is no fallback component. Registry entries reject duplicate IDs and IDs with noncanonical case/whitespace. Missing registrations fail while constructing the admin configuration, before navigation is rendered. Labels and ordering still come from `cmsConfig.extensions`.

To add a future host extension, implement its component, add its `{ id, label }` descriptor in `src/cms/config.js`, then register it in `src/cms/admin.tsx`:

```tsx
// Example only: once a host ReportsAdmin component exists.
import ReportsAdmin from "../components/admin/ReportsAdmin";
const extensionComponents = defineExtensionComponents([
  ["subscribers", SubscriberAdmin],
  ["reports", ReportsAdmin],
]);
// cmsConfig.extensions includes { id: "reports", label: "Reports" }.
const extensions = resolveAdminExtensions(
  cmsConfig.extensions,
  extensionComponents,
);
// Use extensions in adminConfig.
```

Components receive `AdminExtensionProps`, including `onDirty(boolean)` for the existing unsaved-navigation safeguard (components without edits may ignore it). Registration and rendering remain entirely within the ACTYPAA host; adding an extension requires no reusable CMS change. This example does not introduce a Reports extension.

## Related documentation

- [Project layout](overview.md)
- [Verification and fixtures](../development/testing.md)
- [MCP integration](../reference/mcp.md)
- [Content API](../reference/content-api.md)

[Documentation index](../index.md)
