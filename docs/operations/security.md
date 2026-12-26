# Security and privacy

For committee and technical administrators. Treat the technical documentation as internal until its access and contents have been reviewed.

## Core safeguards

- Access to administrative pages and endpoints is restricted through Cloudflare Access.
- CMS API requests additionally verify the signed Access JWT and email allowlist.
- GitHub App credentials remain server-side; installation tokens are never sent to the browser.
- Content operations are restricted to the supported collections and validated filenames.
- The CMS uses validation, Markdown safety checks and GitHub SHA checks to prevent unsafe content writes and inadvertent overwrites.
- Subscriber names and email addresses are personal information. Resend records, legacy R2 backups, exports and administrative access should remain private and limited to authorised committee members.
- Avoid uploading or publishing identifying information about AA members without appropriate permission and consideration of anonymity.

## Related documentation

- [Access policies and credentials](configuration.md)
- [Private OAuth and permissions](../reference/mcp.md)
- [Upload validation and public metadata](../architecture/media.md)
- [Analytics and privacy checks](seo.md)
- [Subscriber backups and consent](r2-migration.md)

[Documentation index](../index.md)
