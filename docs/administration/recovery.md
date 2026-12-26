# Recover unsaved edits and resolve conflicts

For committee editors. Local recovery is not a repository backup and never automatically publishes.

## Events and Fundraising

Unsaved changes are stored in browser `localStorage`, separately for Events and Fundraising, with the original file SHA and editor baseline. Reopening the section offers **Restore local changes** or **Discard local copy**. Other editing is paused until that choice so another post cannot overwrite the pending recovery copy. Saving successfully or explicitly discarding clears it. Leaving an editor retains its recovery copy; restoring never automatically commits. A copy older than 30 days expires when the section is opened. Only one pending editor per collection is retained; this is device/origin-specific and not a multi-tab backup system.

Storage quota/availability failures show a warning and keep the editor usable. Copy changes before leaving if local storage is unavailable. Local copies remain on the device after signing out; on shared devices, discard them explicitly or clear site storage. No credentials or subscriber records are written to local recovery.

## Content conflicts

On a stale SHA or ambiguous save, use **Copy local changes** (selectable-text fallback), then **Load latest repository version** after confirmation. For duplicate new addresses, load the existing post or choose another address. Saving pauses until reviewed; never blindly retry.

## Site Settings

A synchronous lock prevents duplicate saves. Navigation/reload/sign-out warnings protect unsaved work, including recovery awaiting review. Settings recovery uses `actypaa:recovery:v1:settings` in device storage plus a tab-specific session copy, retaining the original baseline and SHA. Copies do not expire automatically. Other clean tabs cannot erase a pending backup; another tab's edits produce a warning. Device storage retains one pending copy, while each open tab keeps its own session copy. Storage failures retain in-memory edits and provide a copy-before-leaving warning. Copies remain device/origin-specific and may remain after sign-out; clear them on shared devices.

When repository settings have changed since the recovery was recorded, the editor immediately warns you. Choose **Review recovered changes**, then select the fields to recover. Untouched fields retain the newest repository values; local-only changes are selected by default. For a field changed both locally and remotely, explicitly choose **Keep my recovered change** or **Keep latest website value**. Values are shown under the familiar section/field labels and preserve line breaks. **Apply selected recovery** adopts the latest repository baseline and SHA; it does not publish. If interrupted publication already saved your values, matching values are recognised without a conflict. Reloading during review retains the original recovery; choices can be made again against the newly loaded version.

On SHA conflict or an uncertain network result, edits remain visible and saving pauses. **Review against latest settings** fetches the newest version and opens the same comparison without discarding local changes. **Copy local settings** supplies an optional backup with selectable text fallback. **Discard local settings** requires confirmation. No force overwrite or automatic write retry is offered. Missing/malformed repository data must be repaired by a maintainer; no guessed SHA is used.

## Related documentation

- [Content editing](content.md)
- [Site Settings](site-settings.md)
- [Content conflict rules](../reference/content-api.md)
- [Repository recovery and handover](../operations/handover.md)

[Documentation index](../index.md)
