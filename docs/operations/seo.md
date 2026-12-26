# Website SEO

For editors and maintainers responsible for metadata, indexing and analytics. External dashboard settings and third-party requirements were not independently verified for this migration.

## Metadata and publishing

BaseLayout uses the Seo component to emit titles, descriptions, canonicals, favicons, Open Graph tags, social cards and JSON-LD in static HTML. The homepage uses the existing Site Settings title and description in src/data/site.json. Pages can pass their own title, description, social image, image alternative text, known dimensions, robots directive and structured data to the layout. Site identity, the canonical URL helper and footer destinations are in src/data/site-identity.mjs.

Events and fundraising posts use their CMS title, description and artwork. Descriptions are converted to plain text for metadata. Social previews use suitable site-hosted artwork and its existing alternative text when supplied. The Media Library manifest supplies dimensions for managed artwork. Other artwork can omit dimensions. The fallback is public/actypaa-social.png, a 1200 × 630 PNG. Regenerate it after a branding change with `node scripts/generate-social-image.mjs`.

The homepage’s Organization and WebSite entities have stable identifiers. Event pages include the same organisation name, alternate name, URL and stable identifier as the homepage and include visible breadcrumbs and matching JSON-LD. Events with confirmed dates can emit general Schema.org Event data. For a single in-person venue, use the existing Location field for the venue name and the optional address field for its full physical address. The full address is emitted in PostalAddress.name, a one-line representation shown in Google’s Event documentation. This format alone does not establish rich-result eligibility. Multiple-venue events such as New Year’s Eve keep their published location as general Schema.org text. [Google Event structured data requirements](https://developers.google.com/search/docs/appearance/structured-data/event#structured-data-type-definitions) A registration URL can describe a registration action. Offers, prices and availability require explicitly published data. Review the convention’s eventual dates and venue before adding Event markup.

Event timestamps follow Canberra time. A date without a time stays a calendar date. A timestamp without an offset is interpreted in Australia/Sydney. A timestamp with an offset identifies a specific instant. An ambiguous autumn wall time uses the earlier occurrence unless an explicit offset selects the later one. Leave a date field absent for an unconfirmed date. The CMS and Astro builds reject supplied nulls, empty strings, invalid dates, nonexistent local times and end dates before the start. A date-only end remains valid through the end of that Canberra day.

## URLs, indexing and upcoming events

Canonicals use the HTTPS apex, trailing slashes and paths without queries or fragments. Cloudflare Static Assets uses its automatic trailing-slash handling for directory-style Astro output and custom 404 handling for missing paths. The Worker routes APIs and enforces admin authentication before delegating to Static Assets.

The existing Astro sitemap integration builds /sitemap-index.xml and its child sitemap. It includes canonical public routes with indexable HTML. The build checks the rendered files reported by Astro and fails with a route-specific diagnostic if expected HTML is missing, unreadable or has an invalid canonical. Drafts have no generated public routes. Pass `robots="noindex"` to the layout to exclude a public HTML page from indexing and the sitemap. Administrative paths are disallowed in robots.txt and remain protected by Cloudflare Access and the Worker. Preview HTML served by the Worker gets the X-Robots-Tag value `noindex, nofollow`.

The homepage selects up to three qualifying events at build time. Date-only events qualify through the last local calendar day. Timed events qualify through a known end time or through their start when no end is specified. Events without confirmed dates stay off the homepage. Published past events remain discoverable through the events listing. The Git-connected deployment rebuilds on content changes. The repository has no scheduled rebuild. If quiet periods leave expired events on the homepage, a daily GitHub Actions schedule can invoke a production Cloudflare Workers Builds deploy hook stored in a repository secret, subject to committee approval. [Cloudflare Workers Builds deploy hooks](https://developers.cloudflare.com/workers/ci-cd/builds/deploy-hooks/)

## Validation after deployment

- In Cloudflare, verify that the apex serves the production Worker. Configure a single HTTPS apex redirect for any public alias. Check that /events?source=check redirects to /events/?source=check, that the canonical URL returns HTTP 200 and that a missing page returns HTTP 404. Verify the preview robots header and the existing Access and Worker protections on every enabled hostname. Check for rules overriding these behaviours or applying noindex to the apex.
- Submit https://actypaa.org.au/sitemap-index.xml in Google Search Console. Request homepage reindexing and review Google’s selected canonical for the homepage and a published event after processing.
- Use the [Rich Results Test](https://search.google.com/test/rich-results) for a public single-venue event with a confirmed physical address. Use the [Schema.org validator](https://validator.schema.org/) for the homepage, breadcrumbs and general multi-venue event data. Check social sharing previews for the homepage and an event with a flyer.
- Confirm that the existing GA4 /gtm.js tag records page views on the HTTPS apex only. Review Enhanced Measurement, especially form interactions and outbound clicks, along with query-parameter data redaction, retention and sharing. Review Google Signals, advertising personalisation and remarketing settings with the committee. Inspect a test signup with synthetic data to confirm no names, emails, challenge tokens or Resend identifiers reach analytics. Subscriptions send form inputs by POST to the same-origin API and the success redirect carries only success=1.
- Check Cloudflare for automatic Web Analytics injection and verify its scope and the Privacy Policy disclosure against the live configuration. Dashboard analytics settings, consent, retention and policy changes require committee review.

Run `npm run test:seo` for a production build and focused regressions. `npm test` builds once before the full Node test suite. The SEO suite uses isolated fixture builds to exercise date validation, publication, indexing and generated output failures. Cross-page metadata duplication involving CMS content is reported with the affected paths as an editorial warning. Missing or duplicate metadata elements within a page, broken internal links and incorrect canonicals fail validation.

## Related documentation

- [Content publishing](../administration/content.md)
- [Homepage defaults](../administration/site-settings.md)
- [Deployment and verification](deployment.md)
- [Privacy](security.md)

[Documentation index](../index.md)
