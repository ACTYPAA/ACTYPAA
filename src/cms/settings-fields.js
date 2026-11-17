export const settingsSections = [
  {
    key: "general",
    label: "General information",
    help: "Public identity and introductory information. The ACTYPAA logo and AA identity statements remain fixed.",
    fields: [
      {
        key: "title",
        label: "Website title",
        max: 150,
        help: "Used for the homepage browser title and pages without their own title.",
      },
      {
        key: "description",
        label: "Website description",
        type: "textarea",
        max: 500,
        help: "Default description for search results; some pages have their own descriptions.",
      },
      { key: "organisationName", label: "Public organisation name", max: 80 },
      { key: "location", label: "Location", max: 150 },
      {
        key: "introduction",
        label: "Organisation introduction",
        type: "textarea",
        max: 2000,
        help: "The main introductory paragraph under the homepage heading.",
      },
    ],
  },
  {
    key: "homepage",
    label: "Homepage content",
    help: "Edit text within the existing sections. Links point to the established convention, about and contact destinations.",
    fields: [
      {
        key: "heroHeading",
        label: "Main homepage heading",
        type: "textarea",
        max: 180,
        help: "Use up to six lines. The final line uses the existing teal emphasis.",
      },
      { key: "conventionLabel", label: "Convention button label", max: 80 },
      { key: "aboutLabel", label: "About button label", max: 80 },
      { key: "aboutHeading", label: "About section heading", max: 200 },
      {
        key: "aboutText",
        label: "About ACTYPAA paragraph",
        type: "textarea",
        max: 3000,
      },
      { key: "involvedHeading", label: "Getting involved heading", max: 200 },
      {
        key: "involvedText",
        label: "Getting involved message",
        type: "textarea",
        max: 2000,
      },
      { key: "involvedLabel", label: "Getting involved link label", max: 80 },
      { key: "newsletterHeading", label: "Newsletter heading", max: 150 },
      {
        key: "newsletterText",
        label: "Newsletter introduction",
        type: "textarea",
        max: 1500,
        help: "Also shown on the subscription page. Update this message when registration opens.",
      },
    ],
  },
  {
    key: "convention",
    label: "Convention information",
    help: "Leave unconfirmed details empty. Dates and times are Canberra local time. These dates also appear on the programme. Session dates stay unchanged and must fit confirmed dates; a maintainer manages the schedule.",
    fields: [
      { key: "name", label: "Convention name", max: 150 },
      {
        key: "announcement",
        label: "Short convention announcement",
        max: 250,
      },
      {
        key: "dateNote",
        label: "Date announcement while dates are unconfirmed",
        max: 250,
        help: "Shown only when no confirmed start date is set, for example “Late 2027”. Clear it to show “Dates to be confirmed”.",
      },
      { key: "startDate", label: "Convention start date", type: "date" },
      { key: "startTime", label: "Start time", type: "time" },
      { key: "endDate", label: "Convention end date", type: "date" },
      { key: "endTime", label: "End time", type: "time" },
      { key: "venueName", label: "Venue name", max: 200 },
      {
        key: "venueAddress",
        label: "Venue address",
        type: "textarea",
        max: 600,
      },
      {
        key: "description",
        label: "General convention description",
        type: "textarea",
        max: 3000,
      },
      {
        key: "registrationUrl",
        label: "Registration URL",
        type: "url",
        max: 2000,
        help: "Leave blank to show registration-update links. Use only an approved public http(s) booking link.",
      },
      {
        key: "information",
        label: "Public convention information message",
        type: "textarea",
        max: 1500,
      },
    ],
  },
  {
    key: "contact",
    label: "Contact information",
    help: "Public details appear on the contact page and in the shared footer. Leave email/phone empty to hide them.",
    fields: [
      {
        key: "email",
        label: "Public contact email",
        type: "email",
        max: 254,
      },
      { key: "phone", label: "Public phone number", type: "tel", max: 40 },
      {
        key: "message",
        label: "Contact page introduction",
        type: "textarea",
        max: 1500,
      },
    ],
  },
  {
    key: "social",
    label: "Social and external links",
    help: "Only these approved link slots are available. Leave a URL empty to disable it. Registration links are managed under Convention information.",
    fields: [
      { key: "facebook", label: "Facebook URL", type: "url", max: 2000 },
      { key: "instagram", label: "Instagram URL", type: "url", max: 2000 },
    ],
  },
  {
    key: "footer",
    label: "Footer content",
    help: "The shared contact details are managed above. AA Tradition messaging, organisation expansion and copyright remain protected in source code.",
    fields: [
      {
        key: "note",
        label: "Additional public footer note",
        type: "textarea",
        max: 600,
        help: "Optional short committee message. Leave blank to hide it; it does not replace the Tradition statement.",
      },
    ],
  },
];
for (const section of settingsSections)
  for (const field of section.fields)
    field.required =
      section.key === "general" ||
      section.key === "homepage" ||
      `${section.key}.${field.key}` === "convention.name";
