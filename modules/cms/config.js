import { z } from "zod";
const repositoryPath = z
  .string()
  .max(240)
  .regex(/^[A-Za-z0-9_-][A-Za-z0-9_.-]*(?:\/[A-Za-z0-9_.-]+)*$/)
  .refine(
    (value) =>
      value
        .split("/")
        .every(
          (part) => part !== "." && part !== ".." && !part.startsWith("."),
        ),
    "Use an explicit repository path without traversal or hidden segments",
  );
const schema = z.custom(
  (value) =>
    typeof value?.parse === "function" &&
    typeof value?.safeParse === "function",
  "Provide a validation schema",
);
const field = z
  .object({
    key: z.string().regex(/^[a-zA-Z][a-zA-Z0-9]*$/),
    label: z.string().min(1),
    type: z.string().optional(),
    required: z.boolean().optional(),
    currency: z.string().optional(),
  })
  .strict();
const configSchema = z
  .object({
    version: z.literal(1),
    id: z.string().regex(/^[a-z0-9-]+$/),
    name: z.string().min(1),
    icon: z.string().min(1),
    locale: z.string().min(1),
    timeZone: z.string().min(1),
    recoveryPrefix: z.string().min(1),
    collections: z
      .record(
        z.string().regex(/^[a-z][a-z0-9-]*$/),
        z
          .object({
            label: z.string().min(1),
            path: repositoryPath,
            schema,
            fields: z.array(field),
            dateField: z.string().optional(),
          })
          .strict(),
      )
      .refine((value) => Object.keys(value).length > 0),
    settings: z.object({ path: repositoryPath, schema }).strict(),
    media: z
      .object({
        path: repositoryPath,
        url: z.string().regex(/^\/(?:[a-zA-Z0-9_-]+\/)+$/),
      })
      .strict(),
    mcp: z
      .object({
        name: z.string().min(1),
        version: z.string().min(1),
        metadataDescription: z.string().min(1),
      })
      .strict(),
  })
  .strict();
export function defineCmsConfig(value) {
  const config = configSchema.parse(value);
  const paths = [
    ...Object.values(config.collections).map((item) => item.path),
    config.settings.path,
    config.media.path,
  ];
  for (const [i, path] of paths.entries())
    if (
      paths.some(
        (other, j) =>
          j !== i &&
          (path === other ||
            path.startsWith(other + "/") ||
            other.startsWith(path + "/")),
      )
    )
      throw Error("CMS repository paths must not overlap");
  new Intl.DateTimeFormat(config.locale, { timeZone: config.timeZone });
  for (const item of Object.values(config.collections)) {
    item.fields.forEach(Object.freeze);
    Object.freeze(item.fields);
    Object.freeze(item);
  }
  Object.freeze(config.collections);
  Object.freeze(config.settings);
  Object.freeze(config.media);
  Object.freeze(config.mcp);
  return Object.freeze(config);
}
