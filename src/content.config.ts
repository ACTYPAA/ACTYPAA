import { defineCollection } from "astro:content";
import { glob, type Loader } from "astro/loaders";
import { z } from "astro/zod";

import { readFile } from "node:fs/promises";
import { parseDocument } from "yaml";
import { eventDatesSchema } from "./lib/content.js";
import { eventDate } from "./lib/event-dates.mjs";

const eventFiles = glob({ pattern: "**/*.md", base: "./src/content/events" });

// Astro's YAML parser converts unquoted timestamps to Date objects and loses
// the distinction between a calendar date, a Sydney wall time and an instant.
const eventLoader: Loader = {
  ...eventFiles,
  async load(context) {
    await eventFiles.load({
      ...context,
      async parseData(entry) {
        const source = await readFile(entry.filePath!, "utf8");
        const frontmatter =
          /^\uFEFF?\s*?---[ \t]*\r?\n((?:[^\n]*\n)*?)---[ \t]*(?:\r?\n|$)/.exec(
            source,
          );
        if (!frontmatter)
          throw new Error(`Invalid event frontmatter in ${entry.filePath}`);
        const document = parseDocument(frontmatter[1], { uniqueKeys: true });
        if (document.errors.length)
          throw new Error(
            `Invalid event frontmatter in ${entry.filePath}: ${document.errors[0].message}`,
          );
        const { date, endDate } = document.toJS({ maxAliasCount: 0 }) ?? {};
        return context.parseData({
          ...entry,
          data: { ...entry.data, date, endDate },
        });
      },
    });
  },
};

const common = {
  title: z.string().min(1),
  description: z.string().min(1),
  image: z.string().optional(),
  imageAlt: z.string().max(500).optional(),
  published: z.coerce.date(),
  draft: z.boolean().default(false),
};

const events = defineCollection({
  loader: eventLoader,
  schema: eventDatesSchema
    .safeExtend({
      ...common,
      location: z.string().optional(),
      venueAddress: z.string().optional(),
      registrationUrl: z.httpUrl().optional(),
    })
    .transform((data) => ({
      ...data,
      date: eventDate(data.date),
      endDate: eventDate(data.endDate),
    })),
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
