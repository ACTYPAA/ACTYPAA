# Subscription API, status and diagnostics

For developers and technical administrators. This is the canonical reference for signup, provider responses and export data semantics.

## Architecture

Astro stays static. The shared `SubscribeForm.astro` protects the homepage and `/subscribe/` with Cloudflare Turnstile. The Worker alone calls Resend Contacts and Segments through native `fetch`. No database, SDK, email send, welcome message, broadcast or double opt-in is introduced.

## Subscription and status behaviour

`POST /api/subscribe` accepts JSON or URL-encoded forms. It enforces POST, same-origin requests, a streamed 4 KiB limit, name/email limits, honeypot and explicit checkbox consent. Email is trimmed and lowercased. Single opt-in means no confirmation email is sent.

The Worker looks up `GET /contacts/{email}` first. A missing contact is created with `POST /contacts` using the full submitted name as `first_name` (no unreliable splitting), then read back. Existing names are retained so an unauthenticated duplicate submission cannot overwrite someone's profile. Duplicate creation conflicts are resolved by reading the contact, not retrying creation. The code never sends `unsubscribed: false`, updates Topics, or clears suppression records. If the contact is globally unsubscribed, it makes no write and returns the same neutral public acknowledgement. Otherwise `POST /contacts/{id}/segments/{segment_id}` must return a successful HTTP response and a valid `{ id: string }` acknowledgement before success. Existing active contacts may be added to the Segment after explicit consent. A contact created before a failed membership request can be completed by a later verified submission.

New, existing and unsubscribed outcomes are distinguished internally. All use the same public response: “Your request has been processed. Existing email preferences are respected.” This avoids exposing whether an address is registered or unsubscribed. An unsubscribe is never reversed by the form or migration; organisers must manage any separately requested resubscription in Resend after appropriate review. Do not delete unsubscribed Contacts as routine cleanup: retaining their status prevents later import from treating them as new. Resend remains authoritative for status and delivery suppressions; subscription status alone is not a deliverability guarantee. Existing Topic opt-outs and suppressions remain untouched. No email is sent here; any future sending workflow must respect Resend preferences, suppressions and unsubscribe links.

Provider requests use eight-second timeouts, including response decoding. No automatic write retries occur after timeouts or other ambiguous results. Transient provider errors never become success. Public errors are short; authentication, validation, malformed-response and configuration failures return 503, while Resend throttling returns 429. Diagnostics contain fixed service/operation identifiers, HTTP status codes and allowlisted response-shape metadata, never names, emails, keys, tokens, URLs, unexpected field names or upstream bodies. Inspect provider status/configuration without copying personal data into logs. Add a Cloudflare rate-limiting rule for POST `/api/subscribe` as appropriate for traffic; provider rate limits are shared across the Resend team.

## Resend response validation and diagnostics

The Worker uses raw HTTP JSON, not the SDK's outer `{ data, error }` wrapper. The current API responses are:

| Operation                                  | Expected response                                                                                                           |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| Create Contact                             | Flat `{ object: "contact", id: string }`; profile fields are not returned by creation                                       |
| Retrieve Contact / retrieve after creation | Flat contact with `id`, `email`, `unsubscribed`, `created_at`; nullable name fields and additional properties are supported |
| Add Contact to Segment                     | Flat `{ id: string }` after successful HTTP status; no promise that this ID equals the Segment ID                           |
| List Contacts                              | `{ object: "list", data: Contact[], has_more: boolean }` with cursor pagination                                             |

A previous validator required the segment-add response ID to equal `RESEND_SEGMENT_ID`. The [API docs example](https://resend.com/docs/api-reference/contacts/add-contact-to-segment) uses a Segment ID, but [Resend's official SDK tests](https://github.com/resend/resend-node/blob/main/src/contacts/segments/contact-segments.spec.ts) return the Contact ID. The response interface only specifies `id: string`. Treating an example value as an identity guarantee rejected successful operations. Tests now cover both examples and keep meaningful validation: successful HTTP status, a flat object and a nonblank string ID are required; an empty response, an SDK wrapper, malformed JSON or missing/wrong-type ID remains an error. Contact identity, boolean unsubscribe status and valid creation dates remain validated. The documented timestamp format with a space and `+00` offset is covered as well as ISO dates.

This validation failure can happen **after the contact and Segment membership already exist**. On a later verified submission the Worker looks up the existing contact first, respects any unsubscribe, and submits membership without creating another contact. A failure or timeout after a write does not trigger an automatic retry, rollback, unsubscribe change or false success. Do not delete contacts or re-import the list to recover from this error.

Response diagnostics now identify `retrieve_contact`, `create_contact`, `retrieve_created_contact`, `add_to_segment` or `list_contacts`, for example:

`subscriber_response_invalid add_to_segment`

Metadata includes upstream HTTP status, root JSON type, fixed expected field names, observed **allowlisted** field names, invalid/missing field names and a fixed reason. Unknown keys are counted, never printed: even an unexpected key can contain an email address. HTTP/network failures also carry the operation name. Browser error text remains unchanged. The older `subscriber_service_failure resend_response 503` message alone cannot identify which validation failed; confirming the exact production branch requires the new diagnostics after a separately approved deployment. This fix reproduces and corrects the SDK-compatible response rejection using mocks without querying or modifying live contacts.

## Subscriber directory and export contract

`GET /api/admin/subscribers` lists only the configured Segment with `GET /contacts?segment_id=...&limit=100&after=...`. All pages are retrieved sequentially and deduplicated by contact ID before sorting newest first. The directory shows subscription status and counts only non-unsubscribed Contacts as subscribers; unsubscribed Segment members remain visible and clearly labelled. JSON/CSV exports include every Segment contact, including unsubscribed status, regardless of UI search. **Filter `status=subscribed` before using an export as an active mailing list**, and still honour Resend suppressions. CSV formula cells remain escaped. Errors during any page fail the entire result, so partial lists are not reported as complete totals.

Compatibility fields `subscribedAt` and `source` now mean Resend contact creation date and `resend`; they are not original signup/consent dates or attribution. The UI labels this explicitly. The Contacts list API does not provide the legacy R2 consent date or an atomic full-list count; totals reflect the successfully fetched pages, and concurrent contact changes can affect a scan. This lightweight implementation buffers the full directory/exports and has a defensive 500-page limit. For very large lists or provider throttling, use Resend's dashboard export; no partial success is returned. The React client never receives the API key.

## Provider references

References: [Turnstile Siteverify](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/), [widget rendering](https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/), [Contacts create](https://resend.com/docs/api-reference/contacts/create-contact), [retrieve](https://resend.com/docs/api-reference/contacts/get-contact), [list](https://resend.com/docs/api-reference/contacts/list-contacts), [Segment membership](https://resend.com/docs/api-reference/contacts/add-contact-to-segment), [pagination](https://resend.com/docs/api-reference/pagination), [usage limits](https://resend.com/docs/api-reference/rate-limit).

## Related documentation

- [Committee subscriber guide](../administration/subscribers.md)
- [Turnstile and Resend setup](../operations/subscriber-configuration.md)
- [Legacy migration](../operations/r2-migration.md)
- [Verification](../development/testing.md)

[Documentation index](../index.md)
