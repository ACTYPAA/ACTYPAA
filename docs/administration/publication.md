# Check publication status

For committee editors. A saved GitHub commit is not proof that a change is public. Do not repeatedly save a post just because deployment is pending.

## Status meanings

The UI distinguishes unsaved local changes, saved commits, pending builds, build success awaiting live verification, confirmed live revisions, unavailable tracking and explicit failures. It never equates a successful Contents API mutation or a green build check with a live deployment.

## What to do

- After an explicit save, watch the commit-specific status. A pending or successful build may still be awaiting live verification.
- Status polling occurs automatically while the tab is visible; use manual refresh or the Dashboard after returning.
- If deployment fails, the previous public build remains served. Retain the commit SHA and ask a maintainer to investigate.
- When the live build includes the saved commit, verify the intended public page; a later commit may have changed it again.

## Related documentation

- [Content editing](content.md)
- [Site Settings](site-settings.md)
- [Technical deployment and failure diagnosis](../operations/deployment.md)

[Documentation index](../index.md)
