import { defineCmsConfig } from "../../modules/cms/config.js";
import { metadataSchemas } from "../lib/content.js";
import { settingsSchema } from "../lib/settings.js";
export const cmsConfig = defineCmsConfig({
  version: 1,
  id: "actypaa",
  name: "ACTYPAA",
  icon: "A",
  locale: "en-AU",
  timeZone: "Australia/Sydney",
  recoveryPrefix: "actypaa:recovery:v1:",
  collections: {
    events: {
      label: "Events",
      path: "src/content/events",
      schema: metadataSchemas.events,
      fields: [
        { key: "date", label: "Event date", type: "date" },
        { key: "endDate", label: "End date", type: "date" },
        { key: "location", label: "Location" },
        { key: "venueAddress", label: "Address (single-venue events only)" },
        { key: "registrationUrl", label: "Registration URL", type: "url" },
      ],
      dateField: "date",
    },
    fundraising: {
      label: "Fundraising",
      path: "src/content/fundraising",
      schema: metadataSchemas.fundraising,
      fields: [
        {
          key: "target",
          label: "Fundraising target (AUD)",
          type: "number",
          currency: "AUD",
        },
        { key: "contributionUrl", label: "Contribution URL", type: "url" },
      ],
    },
    pages: {
      label: "Pages",
      path: "src/content/pages",
      schema: metadataSchemas.pages,
      fields: [],
    },
  },
  extensions: [{ id: "subscribers", label: "Subscribers" }],
  placeholders: [{ id: "convention-programme", label: "Convention Programme" }],
  settings: { path: "src/data/site.json", schema: settingsSchema },
  media: { path: "public/uploads", url: "/uploads/" },
  mcp: {
    name: "actypaa-cms",
    version: "0.1.0",
    metadataDescription:
      "Complete metadata. Both collections require title, description, published. Optional image and imageAlt. Events accept optional date, endDate, location, venueAddress (single-venue events only), registrationUrl. Fundraising accepts target and contributionUrl. Use ISO dates. Draft status is managed by the tools.",
  },
});
