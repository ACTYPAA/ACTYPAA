# Edit Site Settings

For committee editors. Site Settings manages approved public information in one document, not site templates or technical configuration.

## What the committee can edit

| Section                   | Approved public information                                                                                                                                                                                           |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| General information       | Homepage/default browser title and description, organisation display name, introductory paragraph and regional location                                                                                               |
| Homepage content          | Main heading (up to six lines, with the final line using existing emphasis), convention/about button labels, About heading/paragraph, getting-involved heading/message/link label and newsletter heading/introduction |
| Convention information    | Name, short announcement, provisional date announcement, optional start/end dates and times, venue name/address, description, registration URL and public information message                                         |
| Contact information       | Optional public email, phone number and contact-page introduction                                                                                                                                                     |
| Social and external links | Fixed Facebook/Instagram URL slots; registration URL is in the convention section                                                                                                                                     |
| Footer content            | Optional additional committee note; public contact details and social links are reused from their own sections                                                                                                        |

Fields contain plain text, not Markdown, HTML, scripts or embeds. HTML delimiters/control characters, unexpected fields, unsafe URL schemes/credentials, invalid emails, invalid date ranges and oversized values are rejected. URL slots allow only http(s); clearing a URL hides that link or restores the registration-update destination. Optional missing fields/groups normalize to empty strings; required branding/homepage fields must remain valid. Confirmed dates accept ISO calendar dates and 24-hour times interpreted as Canberra local time. A time requires its corresponding date, and the end cannot precede the start. Clearing confirmed dates uses the provisional announcement, or “Dates to be confirmed” when that too is blank. Venue details can stay unconfirmed without inventing a venue or placeholder date.

## Where changes appear

- The homepage retains its existing structure, classes, typography, cards, buttons and signup form. Text is read from the settings document; committees cannot add sections or change destinations except through approved link slots.
- The shared header uses the organisation display name/location and registration destination. About links work from other pages, and the Fundraising navigation spelling is corrected.
- `BaseLayout` uses the configured title/description when a page does not supply its own. Page-specific titles/descriptions remain in source; the form help makes that scope explicit.
- The previously empty convention and contact placeholders now render the shared settings using existing layout/styles. The homepage and convention page reuse the same dates, venue and registration information. The contact page and footer reuse public contact/social details.
- The subscription page uses the same newsletter heading/introduction. Consent remains required; Turnstile, Resend privacy wording and subscriber API behaviour are documented in [subscription reference](../reference/subscriptions.md).
- The footer keeps the existing organisation expansion, AA Tradition 6 statement and copyright. The homepage Tradition 3 statement is also fixed in source. Logos, navigation structure, CSS/layout, templates, infrastructure, analytics, credentials and legal/Tradition statements are not editable settings.
- Convention name and overall dates come exclusively from `src/data/site.json`, including the interactive programme heading. Session records remain in `src/data/programme.json`; day navigation is derived from those session dates, with no separate editable day-date list. The empty About/get-involved page placeholders remain outside this feature; the existing homepage sections continue to serve that content, and getting-involved links now lead to Contact.

## Review, recovery and publication

1. Open **Site Settings** to load the configured GitHub branch. Expand only the relevant grouped sections and edit public information.
2. **Review changes** validates the full document, expands/focuses invalid fields, and shows readable before/after values. Editing again invalidates the previous review.
3. **Save and publish settings** asks for confirmation and creates one `cms: publish site settings` commit using the loaded file SHA. There is no separate settings draft status: unfinished settings are kept locally until publication is explicitly chosen.
4. A successful save reports the returned Git commit and uses the existing ancestry-aware deployment indicator. The site changes only after the existing deployment pipeline successfully builds/serves the new settings; a successful commit alone does not establish that it is live. Recent Dashboard activity now includes settings commits, merged/deduplicated with collection content commits.

## Related documentation

- [Settings recovery and reconciliation](recovery.md)
- [Convention date and programme rules](../architecture/programme.md)
- [Settings API](../reference/settings-api.md)
- [Publication status](publication.md)

[Documentation index](../index.md)
