# Media architecture, limits and safety

For developers and technical administrators. See the committee Media Library guide for editor actions.

## Formats, optimisation and limits

| Limit             | Policy                                                                                                    |
| ----------------- | --------------------------------------------------------------------------------------------------------- |
| Source file       | Static JPEG, PNG or WebP; maximum 12 MiB                                                                  |
| Source dimensions | At most 8192px per side and 24 million pixels, checked before browser decoding                            |
| Stored file       | WebP only; maximum 750 KiB                                                                                |
| Stored dimensions | At most 2000px per side and 4 million pixels                                                              |
| Compression       | Browser WebP quality 0.82 initially, then 0.74 with further proportional resizing if needed; no upscaling |
| Transparency      | Canvas alpha preserved, verified by decoded-pixel tests                                                   |
| Metadata          | Browser canvas removes source metadata; Worker strips ICCP, EXIF and XMP chunks before storage            |
| Library           | Maximum 200 managed images and 50 MiB of current image files                                              |
| Reference scan    | At most 150 Markdown files, 120,000 bytes each; larger/unsupported scans block deletion                   |

SVG, HTML, GIF, HEIC, AVIF, animated PNG/WebP and unsupported containers are rejected initially. File extensions and browser MIME claims are not trusted: browser source headers and actual decoding are checked; the server parses the entire WebP container, checks declared dimensions before decoding, decodes pixels independently, validates dimensions/pixel count, and stores only the metadata-stripped bytes. Trailing data, unsupported chunks and incomplete/undecodable pixel streams are rejected. Browser optimisation is a convenience, never the security boundary.

`@cf-wasm/photon` is used through its explicit workerd entrypoint for platform-compatible Rust/Wasm pixel validation. Its approximately 1.5 MiB Wasm binary is Worker-only; the separate browser encoder fallback described below adds no image service. A header-only parser would be smaller but could not verify malformed compressed pixels. The decoder adapter frees Wasm image allocations on every successful decode; dimensions/file bounds apply before allocation. This uses the existing Worker, not another backend. Check that the deployment's Worker plan/CPU and subrequest limits accommodate image decoding and reference scans; large artwork can exceed the Free plan's small CPU allowance. No plan, limits or compatibility settings were changed automatically.

## Browser WebP compatibility

Some browsers, including iOS WebKit browsers, can decode WebP but return a PNG blob when canvas is asked to export WebP. The CMS detects the returned MIME type instead of interpreting this as an outdated browser. It keeps native encoding when available; otherwise it dynamically imports **`@jsquash/webp@1.5.0`**. Scalar and SIMD codec assets are emitted as same-origin hashed files by Vite, with the library selecting a supported codec. They are fetched only when needed; there is no CDN, external service, worker thread or new cross-origin isolation requirement.

Quality stays at 0.82/82 initially and 0.74/74 on resize retries, with lossless alpha quality, proportional resizing, no upscaling and the existing five-attempt/output-size limit. The 12 MiB input, 8192px/24-million-pixel decode guard, 2000px output and 750 KiB output limits remain unchanged. Metadata-free, compliant WebP input is decoded/validated and reused byte-for-byte; images needing resize or metadata/orientation/colour normalization still take the normal conversion path. Server static-image, pixel, size and metadata validation remains authoritative.

The repository currently sets no CSP on the admin HTML. No production CSP headers are weakened by this change; image-preview API responses retain their sandbox policy. If a host adds a restrictive admin `script-src`, permit same-origin module/asset loading and **`'wasm-unsafe-eval'`** for Wasm compilation on that admin page. JavaScript **`'unsafe-eval'`** is not required and should not be added. Existing inline Astro bootstrap scripts still need their usual hashes/nonces. The browser suite verifies the fallback with hashed bootstrap scripts and the Wasm-only permission, plus a blocked-compilation case that shows a recovery message instead of bypassing policy.

Encoder loading/processing failures advise reloading, trying a smaller static WebP file or asking an administrator to check encoder loading. They never recommend upgrading a browser merely because its native canvas returns PNG. Decoded bitmaps are closed and canvas buffers released on success/failure; preview object URLs retain their existing revocation lifecycle. Native encoding, PNG/null output fallback, transparency, WebP pass-through, oversize/invalid input and cleanup are regression-tested. iOS behaviour is simulated through canvas overrides; physical iPhone/iPad testing remains a useful final device check.

## Repository storage and concurrency

Images live under **`public/uploads/`**, published unchanged by Astro as `/uploads/<filename>.webp`. Default alt text, dimensions, sizes, format and timestamps live in **`public/uploads/_media.json`**, also versioned in Git. That metadata is public alongside the images; do not put private information in uploads or descriptions, even for draft posts.

Media operations compose the existing GitHub provider: the same GitHub App installation, repository, branch, native-fetch wrapper, bounded upstream timeouts and error handling are reused. No token/browser auth, R2 content storage or additional secrets are introduced. The App's existing **Repository contents: Read and write** permission covers the Git Data API used here; deployment Checks read remains optional and unchanged.

An upload creates a Git blob, then a tree containing **both** image and metadata changes, then one commit whose parent is the inspected branch head. A non-forced branch update publishes that commit. Description changes and deletions use the same atomic tree/commit workflow. Every write path is constructed from a fixed allowlist; no browser path or arbitrary tree node is accepted. The existing content publishing flow continues to use the Contents API. Detached blobs/commits may be created when a later branch update conflicts, but no partial media operation appears on the configured branch or triggers a deployment.

Description updates include the image blob SHA and loaded branch revision; a stale version requires refreshing the library. Concurrent branch changes reject the final fast-forward update rather than dropping someone else's content or metadata. Upload/delete commit SHAs are returned separately from blob SHAs for deployment tracking. Library files manually added without metadata show “Not recorded” values; re-upload them for fully managed details. Unsupported directory entries are reported as warnings and never rendered as executable content. Invalid `_media.json` blocks media changes until a maintainer repairs it.

## Deletion safety and interrupted operations

Deletion is confirmed in the UI, then the Worker scans Events and Fundraising at the **same exact repository commit** used as the deletion's parent. Drafts, published files, nested Markdown, image metadata, inline images, reference definitions, encoded/absolute URLs and malformed frontmatter are included. Reference matching is conservative and may also block deletion when the filename is mentioned in prose. Matches identify the post title, collection and draft status where readable. No force-delete option is exposed. If the repository moves during the scan/write, the final non-forced update fails safely. Unreadable files, truncated trees and scan limits fail closed.

The scan does not inspect templates, programme JSON, external sites, unpublished browser buffers or older public deployments. Never use this limited library as a general file deleter for manually maintained site assets. Saving a content post rechecks referenced local library images and rejects known deleted selections, but this does not lock the separate Contents API transaction against a deletion racing immediately after that check. A maintainer should review any unusual concurrent editing/deletion scenario. Removing a reference from a saved post and deleting its image can occur before the reference-removal deployment finishes; the next successful build reflects the current repository together, while the existing public asset build remains intact until then.

A synchronous lock prevents duplicate UI submissions. Cancelling/interrupting an upload cannot undo a GitHub request already in flight, so the UI retains its pending preview/ID and asks the editor to refresh before retrying. Repeated IDs cannot overwrite an existing image. Public URL copying makes the deployment delay explicit. Pending source files are held in memory, not browser recovery storage; refresh/sign-out warns but cannot restore a discarded local file. Post text and selected image URLs/alt text still use existing draft recovery.

## Configuration and compatibility

No new Cloudflare bindings, Access applications, environment variables, GitHub permissions or external services are required. Retain the existing protected `/admin/*` and `/api/admin/*` paths, Worker-first asset routing, App credentials and optional deployment-check configuration. Ensure build watch paths include `public/uploads/` and the repository's normal content paths if custom watch filters are configured; external Cloudflare console settings were not inspected or changed. Wrangler bundles the Wasm module through the package's supported workerd import. The source configuration note describes older browsers without `createImageBitmap`, canvas WebP output or native dialog support as unsupported by the picker. Its later encoder description explicitly supports missing native WebP output via Wasm. Verify the actual minimum capabilities; see [audit item A03](../operations/review-notes.md).

## Storage capacity and limitations

Repository-backed storage is suitable for this deliberately small library; every image remains in Git history after deletion, so the 50 MiB limit measures current images, not cumulative repository history. Listings are not paginated, thumbnails load optimised originals lazily through the protected API, and upload bytes are not resumable. Review repository growth before increasing caps. R2 could reduce history growth for a future large media library, but is neither required nor introduced here.

## Related documentation

- [Editor guide](../administration/media.md)
- [Media API](../reference/media-api.md)
- [Media tests](../development/testing.md)
- [Worker and GitHub configuration](../operations/configuration.md)

[Documentation index](../index.md)
