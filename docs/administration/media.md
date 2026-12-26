# Media Library

For committee editors uploading event and fundraising artwork. Do not upload identifying information about AA members without permission and consideration of anonymity. Uploaded files and default descriptions are public after deployment, including artwork used only in drafts.

## Choosing artwork

Committee members can use **Media Library** in admin, or **Choose or upload image** in Events/Fundraising. Pick an existing image or upload one without leaving the editor. The modal traps keyboard focus, supports Escape/close, and leaves unsaved post content intact. Featured images keep their `/uploads/...webp` URL in the existing `image` field and a per-post description in optional `imageAlt`. **Insert image from library** inserts an ordinary Markdown image with escaped alt text into the body. **Remove image** removes the featured selection, not the library file.

## Upload and manage artwork

1. Drop one JPEG, PNG or WebP file onto the upload area, or choose it with the file input.
2. Review the optimised preview, give it a useful image name, and write a default description. Uploading is an explicit action; selecting a source file does not commit anything.
3. **Upload image** shows transfer progress, followed by validation/commit status. Once committed, the image can immediately be previewed and selected through the protected API. Its public URL becomes available only after a successful site deployment. The existing commit-specific deployment indicator is reused.
4. Search filenames/descriptions and sort by filename or recorded upload date. The responsive grid and details panel show dimensions, size, format, upload time, descriptions and URL-copy controls.
5. **Save default description** updates the library default. Selecting an image can use different alt text for that post; updating a library default does not rewrite existing posts. Blank alt text is appropriate only for decorative images.

Uploads are individually named with a sanitised lowercase stem and a UUID. The client retains the UUID across retries of a pending upload, and the server derives and validates the final filename. A repeated filename is rejected; existing bytes are never overwritten. Renaming the pending image is supported before upload. Moving folders or renaming existing assets is deliberately excluded to keep saved URLs stable.

## Before deleting or retrying

- Use static JPEG, PNG or WebP. Source limit: 12 MiB, 8192px per side and 24 million pixels. Stored WebP limit: 750 KiB and 2000px per side.
- Deletion checks saved Events and Fundraising, including drafts, but not unsaved editors, templates or external uses. Review those uses before deleting. There is no force-delete control.
- If an upload is interrupted, refresh the library before retrying; the commit may already exist. Pending source files are not recovered after reload.
- For complete technical limits and browser issues, see the media reference below.

## Related documentation

- [Supported formats, limits and deletion safety](../architecture/media.md)
- [Use images in posts](content.md)
- [Publication status](publication.md)
- [Media API](../reference/media-api.md)

[Documentation index](../index.md)
