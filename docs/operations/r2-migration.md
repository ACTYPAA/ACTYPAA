# Legacy R2 subscriber migration

One-time runbook for technical administrators. Do not apply this procedure unless migration is still required and explicitly authorised. The source documents do not establish whether production cutover or bucket retirement has actually occurred.

## One-time R2 migration

Removing an R2 binding does not delete its bucket or objects. This change removes the `SUBSCRIBERS` application binding and all runtime R2 subscriber reads/writes; it never deletes data. The existing buckets `actypaa-subscribers` and `actypaa-subscribers-preview` must be preserved until migration is verified.

1. **Before cutover**, obtain an authenticated JSON export from the old deployed `/api/admin/export?format=json`. It already reads every `subscribers/<uuid>.json` page. Save it as a private `records.json` outside the repository, alongside a read-only R2 backup/inventory. If the old deployment is unavailable, use Cloudflare's authenticated R2 console or S3-compatible read-only tooling to list all `subscribers/` objects and combine their JSON records into the same array. Confirm object counts and account for malformed/missing objects. Do not enable public bucket access. No data is fetched or imported automatically by this PR.
2. Arrange a short signup pause during the final snapshot/cutover or collect and reconcile a final delta. Keep the old implementation available for export until completeness is checked. Never restore old R2 writes after cutover as an automatic fallback.
3. Legacy records contain no explicit consent field. Review the deployed form, collection period, audit evidence and removal requests before deciding which records have valid explicit consent. Create a separate private `consent-ids.json` array of approved record IDs, for example `["reviewed-record-id"]`. Keep the evidence and original UTC dates with the backup. **Do not approve every ID solely because the record exists.** Records without established consent are skipped. Include any known opt-outs in the input with `unsubscribed: true`, `status: "unsubscribed"`, or `consent: false`; one opt-out blocks the entire normalized-email group. Review any external suppression/removal list before approving IDs.
4. Run the dry run (no credentials or network needed):

```sh
node scripts/migrate-subscribers.mjs /private/records.json /private/consent-ids.json
```

5. Only after migration is approved, supply `RESEND_API_KEY` and `RESEND_SEGMENT_ID` through the process environment or a private Node environment file outside the repository, then explicitly apply:

```sh
node --env-file=/private/migration.env scripts/migrate-subscribers.mjs /private/records.json /private/consent-ids.json --apply
```

The script trims/lowercases email, consolidates duplicates, validates names/emails/dates, skips unapproved/opted-out groups and checks Resend's existing status before membership. It never opts an unsubscribed contact back in, patches preferences, sends email, deletes R2 or runs at build/deploy/startup. It emits aggregate counts only. Apply stops on the first failed/ambiguous provider operation; investigate and safely rerun the same input. Existing contacts and Segment membership are reused. Counts on reruns can differ from the initial run because Contacts already exist. A pause between contacts limits migration traffic; other team traffic can still cause throttling.

6. Reconcile the private normalized eligible-email set against the **complete** Resend Segment export. Account for duplicates, invalid/unapproved records and existing unsubscribe exclusions separately; do not compare raw R2 count to active subscriber count. Verify names, statuses, Segment membership, JSON and CSV exports, Access protection and both forms. A migration that stopped with an error is incomplete; rerun after review. Preserve original timestamps and consent evidence in the private archive; Resend creation time is not historical consent time.
7. Keep the R2 backup and buckets through the agreed retention/rollback period. After an organiser explicitly confirms completeness and retention requirements, manually retire the old buckets in Cloudflare's R2 dashboard. Do not delete them merely because the binding is gone. This PR performs no deployment, migration apply, subscription or bucket deletion.

## Related documentation

- [Resend setup](subscriber-configuration.md)
- [Status and consent semantics](../reference/subscriptions.md)
- [Privacy and access](security.md)

[Documentation index](../index.md)
