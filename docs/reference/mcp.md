# Private ChatGPT MCP integration

For technical administrators and integration developers. Keep the connection private; production rollout is a separate approval decision.

## Private ChatGPT connection (staging first)

Protect the exact staging hostname and `/mcp` path with a dedicated Cloudflare
Access application and enable [Managed OAuth](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/managed-oauth/).
Keep the browser CMS on its separate Access application and audience. Restrict
the MCP Access policy to the approved operator's identity. Enable dynamic client
registration for the exact redirect URI shown by ChatGPT and leave localhost
and loopback disabled. Use a short access token lifetime (5–15 minutes).
Cloudflare serves OAuth discovery and resolves the opaque bearer token. The
Worker verifies the signed `Cf-Access-Jwt-Assertion` for the dedicated MCP
audience and checks the signed email against the approved operator and the
existing committee allowlist.

| Worker variable         | Staging configuration                                   |
| ----------------------- | ------------------------------------------------------- |
| `ACCESS_TEAM_DOMAIN`    | Existing Access team hostname used to verify assertions |
| `CMS_PLUGIN_RESOURCE`   | Exact staging HTTPS URL ending in `/mcp`                |
| `CMS_PLUGIN_ACCESS_AUD` | Audience of the dedicated MCP Access application        |
| `CMS_PLUGIN_EMAIL`      | Approved operator's email, also in `CMS_ADMIN_EMAILS`   |
| `CMS_PLUGIN_ROLE`       | `read` (default), `draft`, or `publish`                 |

The Worker assigns permissions separately from Managed OAuth. The read role
can list and get content. The draft role adds draft creation and editing. The
publish role adds publishing and edits to existing live content. Start with
read and enable write access after checking the isolated staging GitHub target.
Keep GitHub App credentials in Worker secrets.

Drafts are commits on the configured branch, hidden by Astro's draft filtering.
Updating an item preserves draft status. Publishing flips its draft flag and
returns the Git commit SHA. Check the corresponding build before treating it as
live. Use the existing committee CMS for deletion.

After approval, connect the staging URL as an OAuth-enabled custom MCP server
in ChatGPT. For a standalone private package, use the verified staging URL as
the `streamable-http` server in its `mcp.json` and an Agent Plugins 1.0
`plugin.json` manifest. Keep the connection private. See [ChatGPT connection setup](https://developers.openai.com/api/docs/guides/custom-mcp-server).

Verify discovery and OAuth login on staging, then test an unapproved account,
the read-only Worker role, draft create/edit, stale SHA rejection, publishing, the
resulting Git commit and the staging Astro output. Also verify browser Access
sign-in on staging. Production setup is a separate rollout decision.

## Related documentation

- [Module boundaries](../architecture/cms-module.md)
- [Shared content API contract](content-api.md)
- [Browser CMS authentication](../operations/configuration.md)
- [Publication verification](../operations/deployment.md)

[Documentation index](../index.md)
