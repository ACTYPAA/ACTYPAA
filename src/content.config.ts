import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

const common = {
  title: z.string().min(1),
  description: z.string().min(1),
  image: z.string().optional(),
  imageAlt: z.string().max(500).optional(),
  published: z.coerce.date(),
  draft: z.boolean().default(false),
};

const events = defineCollection({
  loader: glob({
    pattern: "**/*.md",
    base: "./src/content/events",
  }),
  schema: z.object({
    ...common,
    date: z.coerce.date(),
    endDate: z.coerce.date().optional(),
    location: z.string().optional(),
    registrationUrl: z.httpUrl().optional(),
  }),
});

const fundraising = defineCollection({
  loader: glob({
    pattern: "**/*.md",
    base: "./src/content/fundraising",
  }),
  schema: z.object({
    ...common,
    target: z.number().positive().optional(),
    contributionUrl: z.httpUrl().optional(),
  }),
});

const pages = defineCollection({
  loader: glob({
    pattern: "**/*.md",
    base: "./src/content/pages",
  }),
  schema: z.object({
    ...common,
  }),
});

export const collections = {
  events,
  fundraising,
  pages,
};
