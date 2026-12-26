# Manage subscribers

For authorised committee members. Use the Subscribers section of the protected admin dashboard to search, review status and export the configured Segment. Subscriber names and email addresses are personal information; exports must remain private.

## Counts and exports

- Only contacts not globally unsubscribed count as subscribers. Unsubscribed Segment members remain visible and labelled.
- CSV and JSON exports include all Segment contacts regardless of the current search filter. Filter `status=subscribed` before using an export as a mailing list, and honour Resend suppressions and Topic preferences.
- Contact creation time is not proof of initial signup or consent. Do not delete unsubscribed contacts as routine cleanup or opt them back in through migration. Manage a separately requested resubscription in Resend after review.
- The site sends no welcome/confirmation or broadcast email; signup is single opt-in. A successful public response does not reveal whether a contact already exists.
- If the directory fails or the list is very large, ask a maintainer to investigate or use the Resend dashboard export. Never treat a partial export as complete.

## Related documentation

- [Subscription behaviour, exports and diagnostics](../reference/subscriptions.md)
- [Turnstile and Resend configuration](../operations/subscriber-configuration.md)
- [Legacy migration runbook](../operations/r2-migration.md)

[Documentation index](../index.md)
