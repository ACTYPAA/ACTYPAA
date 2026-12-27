# Configuration reference index

For technical administrators. Value definitions, permissions and setup instructions remain canonical in the linked pages; no actual credentials or live environment values are included.

## Variables by scope

| Scope                  | Names                                                                                                                                               |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| CMS GitHub App         | `GITHUB_APP_ID`, `GITHUB_INSTALLATION_ID`, `GITHUB_PRIVATE_KEY`, `GITHUB_OWNER`, `GITHUB_REPO`, `GITHUB_BRANCH`, optional `GITHUB_DEPLOYMENT_CHECK` |
| Access                 | `CMS_ADMIN_EMAILS`, `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`                                                                                              |
| MCP                    | `CMS_PLUGIN_RESOURCE`, `CMS_PLUGIN_ACCESS_AUD`, `CMS_PLUGIN_EMAIL`, `CMS_PLUGIN_ROLE`                                                               |
| Subscriptions          | `PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`, `RESEND_API_KEY`, `RESEND_SEGMENT_ID`                                                          |
| Build revision         | `WORKERS_CI_COMMIT_SHA`, `CF_PAGES_COMMIT_SHA`, `SITE_COMMIT_SHA`                                                                                   |
| Local development only | `LOCAL_ADMIN` (subscriber loopback bypass only; never CMS/MCP)                                                                                      |

## Related documentation

- [Cloudflare Access and GitHub App variables](../operations/configuration.md)
- [MCP variables](mcp.md)
- [Turnstile and Resend variables](../operations/subscriber-configuration.md)
- [Build revision variables](../operations/deployment.md)
- [Local development variables](../development/getting-started.md)

[Documentation index](../index.md)
