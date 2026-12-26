# Local development

For developers. Use a local clone and keep production credentials and data out of tests.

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

## Worker-backed subscriber development

1. The subscriber documentation specifies `npm install` (the root quick start specifies `npm ci`; see [audit item A05](../operations/review-notes.md)); copy `.env.example` to `.env` and `.dev.vars.example` to `.dev.vars`. Keep both private.
2. For UI checks, use a separate development Turnstile widget restricted to `localhost` and the matching secret. Cloudflare's documented dummy keys can test pass/fail/duplicate challenges, but Siteverify's dummy hostname/action may not match this Worker's strict checks: use mocked tests for those cases rather than weakening validation. Never use dummy keys in production.
3. For any approved live development subscription checks, use an isolated Resend account/Segment and credentials, never production subscribers. Disable pre-existing Resend automations/webhooks that would send welcome emails on Contact creation. Creating contacts in an account with such automation could trigger third-party behaviour outside this code.
4. Run `npm run build`, then `npm run preview:cloudflare`. Open `http://localhost:8789/subscribe/` and `/admin/`. Astro's dev server alone has no API. For styling-only work start `npm run dev -- --background` and manage it with `npx astro dev status`, `npx astro dev logs`, `npx astro dev stop`. Rebuild for Wrangler.
5. `LOCAL_ADMIN=true` bypasses Access only for subscriber admin routes on loopback, not CMS or deployed hosts. Test deployed admin protection separately with allowed and denied identities.

## Related documentation

- [Validation and test suites](testing.md)
- [Repository layout](../architecture/overview.md)
- [CMS credentials](../operations/configuration.md)
- [Subscriber credentials](../operations/subscriber-configuration.md)

[Documentation index](../index.md)
