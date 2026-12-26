# Edit and publish events and fundraising

For committee editors using the protected `/admin/` dashboard. Use the CMS for routine updates; no Git access is needed.

## Publishing workflow

1. Open the Access-protected `/admin/` interface.
2. Select **Events** or **Fundraising**.
3. Create or edit a post, including its metadata and Markdown body.
4. Choose **Save draft** or **Publish**.
5. The Worker validates the submission and commits the file to the configured GitHub branch.
6. The existing Cloudflare Git integration builds and deploys the changed public website.

## Editing and publication

Use **Create new**, fill in the metadata, and generate a web address from the title. **Save draft** always commits `draft: true`; **Publish** commits `draft: false`. A public post saved as a draft remains public until the next successful deployment removes it. A successful commit reports GitHub state, not deployment completion. If the deployment fails, the existing public build remains served. GitHub remains the recovery/history source.

The editor uses a Markdown textarea with an accessible formatting button group (bold, italic, headings, lists, quotes and links) and `react-markdown` preview with public prose CSS. Buttons preserve the selection and return focus to the editor. Image/date/target metadata is included in the preview; URL restrictions match server validation. It supports headings, emphasis, lists, images and links. No rich-text editor is installed; this keeps the initial UI and serialization small and predictable. React escapes rendered text; preview raw HTML is disabled. Server-side Markdown AST validation rejects raw HTML and unsafe link/image/reference destinations before commits, protecting Astro's public Markdown renderer. Existing HTML documents must be corrected in the repository before the CMS will edit them. Remote media can still be referenced by URL. The Media Library manages repository-backed uploads and provides a reusable picker for both editors.

The UI warns before leaving unsaved edits or active operations, including sign-out; confirms publishing, unpublishing a published post, and deletion; retains failed edits; and exposes labelled controls, field-level validation, focus styles, status/error announcements and responsive layouts. A synchronous submission lock prevents double-click/Enter duplicate requests. Only explicitly saving changes writes to GitHub.

## Related documentation

- [Upload and select artwork](media.md)
- [Edit site settings](site-settings.md)
- [Recover unsaved work and resolve conflicts](recovery.md)
- [Check whether a saved change is live](publication.md)
- [Event dates and metadata](../operations/seo.md)

[Documentation index](../index.md)
