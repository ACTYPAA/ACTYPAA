import { z } from "zod";
export const BUILTIN_NAVIGATION = Object.freeze([
  Object.freeze({ id: "dashboard", label: "Dashboard" }),
  Object.freeze({ id: "media-library", label: "Media Library" }),
  Object.freeze({ id: "site-settings", label: "Site Settings" }),
]);
const navigationId = z
  .string()
  .regex(
    /^[a-z][a-z0-9-]*$/,
    "Navigation identifiers must use lowercase letters, digits and hyphens, beginning with a letter.",
  );
const navigationLabel = z
  .string()
  .trim()
  .min(1, "Navigation labels cannot be blank.");
const navigationEntry = z
  .object({ id: navigationId, label: navigationLabel })
  .strict();
export const normaliseNavigationLabel = (label) =>
  label.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();
// Called by configuration loading and React mounting, including UI extensions.
/** @param {{collections: Record<string,{label:string}>, extensions?: ReadonlyArray<{id:string,label:string}>, placeholders?: ReadonlyArray<{id:string,label:string}>}} config */
export function createNavigation({
  collections,
  extensions = [],
  placeholders = [],
}) {
  const ids = new Map(),
    labels = new Map();
  const add = (entry, kind) => {
    navigationId.parse(entry.id);
    navigationLabel.parse(entry.label);
    const label = normaliseNavigationLabel(entry.label);
    if (ids.has(entry.id))
      throw Error(
        `Navigation identifier "${entry.id}" for ${kind} conflicts with ${ids.get(entry.id)}. Choose a unique identifier; dashboard, media-library, site-settings, media and settings are reserved.`,
      );
    if (labels.has(label))
      throw Error(
        `Navigation label "${entry.label}" for ${kind} conflicts with ${labels.get(label)}. Choose a unique label (case and whitespace are ignored).`,
      );
    ids.set(entry.id, kind);
    labels.set(label, kind);
    return { id: entry.id, label: entry.label.trim(), kind };
  };
  const builtins = BUILTIN_NAVIGATION.map((entry) =>
    add(entry, "built-in module"),
  );
  ids.set("media", "built-in media module");
  ids.set("settings", "built-in settings module");
  const extra = extensions.map((entry) => add(entry, "extension"));
  const content = Object.entries(collections).map(([id, entry]) =>
    add({ id, label: entry.label }, "collection"),
  );
  const future = placeholders.map((entry) => add(entry, "placeholder"));
  return [builtins[0], ...extra, ...content, ...builtins.slice(1), ...future];
}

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
        navigationId,
        z
          .object({
            label: navigationLabel,
            path: repositoryPath,
            schema,
            fields: z.array(field),
            dateField: z.string().optional(),
          })
          .strict(),
      )
      .refine((value) => Object.keys(value).length > 0),
    extensions: z.array(navigationEntry).default([]),
    placeholders: z.array(navigationEntry).default([]),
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
  createNavigation(config);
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
  for (const entries of [config.extensions, config.placeholders]) {
    entries.forEach(Object.freeze);
    Object.freeze(entries);
  }
  Object.freeze(config.collections);
  Object.freeze(config.settings);
  Object.freeze(config.media);
  Object.freeze(config.mcp);
  return Object.freeze(config);
}
