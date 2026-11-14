import { z } from "zod";
import { fromMarkdown } from "mdast-util-from-markdown";
export const collections = ["events", "fundraising"];
export const slugSchema = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const slugify = (text) =>
  text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 100)
    .replace(/-$/, "");
export function safeUrl(value) {
  return (
    !/[\x00-\x20\\]/.test(value) &&
    (/^https?:\/\//i.test(value) ||
      /^\/(?!\/)/.test(value) ||
      /^#[\w-]+$/.test(value))
  );
}
export function safeMarkdown(body) {
  let safe = true;
  function walk(node) {
    if (node.type === "html" || (node.url && !safeUrl(node.url))) safe = false;
    node.children?.forEach(walk);
  }
  walk(fromMarkdown(body));
  return safe;
}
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
export const metadataSchemas = {
  events: z
    .object({
      ...commonFields,
      date,
      endDate: date.optional(),
      location: z.string().max(500).optional(),
      registrationUrl: url.optional(),
    })
    .strict()
    .refine((v) => !v.endDate || Date.parse(v.endDate) >= Date.parse(v.date), {
      message: "End date must follow event date",
      path: ["endDate"],
    }),
  fundraising: z
    .object({
      ...commonFields,
      target: z.number().positive().optional(),
      contributionUrl: url.optional(),
    })
    .strict(),
};
export function documentSchema(collection) {
  return z
    .object({
      metadata: metadataSchemas[collection],
      body: z
        .string()
        .max(100000)
        .refine(safeMarkdown, "Raw HTML and unsafe links are not supported"),
    })
    .strict();
}
