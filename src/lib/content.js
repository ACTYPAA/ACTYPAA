import { eventDate } from "./event-dates.mjs";
import { z } from "zod";
import { createContentModel, safeUrl } from "../../modules/cms/lib/content.js";
export const collections = ["events", "fundraising", "pages"];
const text = z.string().trim().min(1).max(300);
const date = z.union([
  z.iso.date(),
  z.iso.datetime({ local: true, offset: true }),
]);
const url = z.httpUrl().max(2000);
export const commonFields = {
  title: text,
  description: z.string().trim().min(1).max(2000),
  image: z
    .string()
    .max(2000)
    .refine(safeUrl, "Use an http(s) URL or site path")
    .optional(),
  imageAlt: z.string().max(500).optional(),
  published: date,
  draft: z.boolean().default(false),
};
const validEventDate = z
  .string()
  .refine((value) => Boolean(eventDate(value)), {
    message:
      "Use a valid ISO calendar date or timestamp (Canberra time if no offset is supplied)",
  })
  .optional();

export const eventDatesSchema = z
  .object({
    date: validEventDate,
    endDate: validEventDate,
  })
  .refine(
    ({ date, endDate }) => {
      const start = eventDate(date);
      const end = eventDate(endDate);
      return !start || !end || end.expiresAt >= start.startsAt;
    },
    { path: ["endDate"], message: "End date must follow event date" },
  );

export const metadataSchemas = {
  events: eventDatesSchema
    .safeExtend({
      ...commonFields,
      location: z.string().max(500).optional(),
      venueAddress: z.string().max(500).optional(),
      registrationUrl: url.optional(),
    })
    .strict(),
  fundraising: z
    .object({
      ...commonFields,
      target: z.number().positive().optional(),
      contributionUrl: url.optional(),
    })
    .strict(),
  pages: z
    .object({
      ...commonFields,
    })
    .strict(),
};
export {
  slugSchema,
  slugify,
  safeUrl,
  safeMarkdown,
} from "../../modules/cms/lib/content.js";
export function documentSchema(collection) {
  return createContentModel({
    collections: Object.fromEntries(
      Object.entries(metadataSchemas).map(([id, schema]) => [id, { schema }]),
    ),
  }).documentSchema(collection);
}
