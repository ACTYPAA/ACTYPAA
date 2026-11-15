import { z } from "zod";
import { formatSydneyDate, sydneyInstant } from "./convention.js";
const plain = z
  .string()
  .trim()
  .refine(
    (value) => !/[<>\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value),
    "Use plain text without HTML or control characters.",
  );
const required = (max) => plain.pipe(z.string().min(1).max(max));
const optional = (max) => plain.pipe(z.string().max(max)).default("");
const optionalUrl = z
  .union([
    z.literal(""),
    z
      .url({ protocol: /^https?$/ })
      .max(2000)
      .refine((value) => {
        try {
          const url = new URL(value);
          return !url.username && !url.password && !/[\s<>\\]/.test(value);
        } catch {
          return false;
        }
      }, "Use an http(s) URL without credentials."),
  ])
  .default("");
const date = z.union([z.literal(""), z.iso.date()]).default("");
const time = z
  .union([
    z.literal(""),
    z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, "Use a valid time."),
  ])
  .default("");
export const settingsSchema = z
  .object({
    version: z.literal(1),
    general: z
      .object({
        title: required(150),
        description: required(500),
        organisationName: required(80),
        introduction: required(2000),
        location: required(150),
      })
      .strict(),
    homepage: z
      .object({
        heroHeading: required(180).refine(
          (value) => value.split("\n").length <= 6,
          "Use at most six heading lines.",
        ),
        conventionLabel: required(80),
        aboutLabel: required(80),
        aboutHeading: required(200),
        aboutText: required(3000),
        involvedHeading: required(200),
        involvedText: required(2000),
        involvedLabel: required(80),
        newsletterHeading: required(150),
        newsletterText: required(1500),
      })
      .strict(),
    convention: z
      .object({
        name: required(150),
        announcement: optional(250),
        dateNote: optional(250),
        startDate: date,
        startTime: time,
        endDate: date,
        endTime: time,
        venueName: optional(200),
        venueAddress: optional(600),
        description: optional(3000),
        registrationUrl: optionalUrl,
        information: optional(1500),
      })
      .strict(),
    contact: z
      .object({
        email: z.union([z.literal(""), z.email().max(254)]).default(""),
        phone: z
          .union([
            z.literal(""),
            z
              .string()
              .max(40)
              .regex(
                /^\+?[0-9][0-9 ()-]{3,38}[0-9]$/,
                "Enter a phone number using digits, spaces, +, parentheses or hyphens.",
              ),
          ])
          .default(""),
        message: optional(1500),
      })
      .strict()
      .prefault({}),
    social: z
      .object({ facebook: optionalUrl, instagram: optionalUrl })
      .strict()
      .prefault({}),
    footer: z
      .object({ note: optional(600) })
      .strict()
      .prefault({}),
  })
  .strict()
  .superRefine((value, context) => {
    const c = value.convention;
    const issue = (field, message) =>
      context.addIssue({
        code: "custom",
        path: ["convention", field],
        message,
      });
    for (const prefix of ["start", "end"])
      if (c[prefix + "Date"] && c[prefix + "Time"]) {
        try {
          sydneyInstant(c[prefix + "Date"], c[prefix + "Time"]);
        } catch {
          issue(
            prefix + "Time",
            "This time does not exist in Australia/Sydney. Choose a valid local time.",
          );
        }
      }
    if (c.startTime && !c.startDate)
      issue("startTime", "Set a start date before adding a start time.");
    if (c.endDate && !c.startDate)
      issue("endDate", "Set a start date before adding an end date.");
    if (c.endTime && !c.endDate)
      issue("endTime", "Set an end date before adding an end time.");
    if (
      c.endDate &&
      c.startDate &&
      (c.endDate < c.startDate ||
        (c.endDate === c.startDate &&
          c.startTime &&
          c.endTime &&
          c.endTime < c.startTime))
    )
      issue("endDate", "The convention must end after it starts.");
  });
export function conventionDate(convention) {
  if (!convention.startDate)
    return convention.dateNote || "Dates to be confirmed";
  const format = formatSydneyDate;
  const start =
    format(convention.startDate) +
    (convention.startTime ? ` at ${convention.startTime}` : "");
  const end = convention.endDate
    ? ` – ${format(convention.endDate)}${convention.endTime ? ` at ${convention.endTime}` : ""}`
    : "";
  return (
    start +
    end +
    (convention.startTime || convention.endTime ? " (Canberra time)" : "")
  );
}
// Local recovery accepts incomplete edits but only the known document shape; submission still uses the full schema.
export const SETTINGS_RECOVERY_KEY = "actypaa:recovery:v1:settings";
export function readSettingsRecovery(storage) {
  try {
    const value = JSON.parse(storage.getItem(SETTINGS_RECOVERY_KEY) || "null");
    if (
      value?.version !== 1 ||
      typeof value.sha !== "string" ||
      !/^[a-f0-9]{40}$/.test(value.sha) ||
      !Number.isFinite(value.savedAt) ||
      !value.settings ||
      !value.baseline
    )
      return null;
    const baseline = settingsSchema.safeParse(value.baseline);
    if (!baseline.success) return null;
    const groups = [
      "general",
      "homepage",
      "convention",
      "contact",
      "social",
      "footer",
    ];
    if (
      value.settings.version !== 1 ||
      Object.keys(value.settings).some(
        (key) => key !== "version" && !groups.includes(key),
      )
    )
      return null;
    if (
      !groups.every(
        (group) =>
          value.settings[group] &&
          Object.keys(value.settings[group]).sort().join("|") ===
            Object.keys(baseline.data[group]).sort().join("|") &&
          Object.values(value.settings[group]).every(
            (entry) => typeof entry === "string",
          ),
      )
    )
      return null;
    return value;
  } catch {
    return null;
  }
}
export function writeSettingsRecovery(storage, value) {
  storage.setItem(
    SETTINGS_RECOVERY_KEY,
    JSON.stringify({ ...value, version: 1, savedAt: Date.now() }),
  );
}
export function clearSettingsRecovery(storage) {
  storage.removeItem(SETTINGS_RECOVERY_KEY);
}
export function settingsChanges(before, after) {
  const changes = [];
  for (const group of [
    "general",
    "homepage",
    "convention",
    "contact",
    "social",
    "footer",
  ])
    for (const key of Object.keys(after[group]))
      if (before[group][key] !== after[group][key])
        changes.push({
          path: `${group}.${key}`,
          before: before[group][key],
          after: after[group][key],
        });
  return changes;
}

// Settings have a fixed two-level string shape; this is deliberately not a generic merge engine.
export function reconcileSettings(
  baseline,
  local,
  latest,
  choices = {},
  selected,
) {
  const settings = structuredClone(latest),
    conflicts = [],
    changes = settingsChanges(baseline, local),
    unresolved = [];
  for (const change of changes) {
    const [group, field] = change.path.split("."),
      remote = latest[group][field];
    if (remote === change.after) continue; // An interrupted save may already be in the repository.
    if (remote !== change.before) {
      conflicts.push({ ...change, remote });
      if (!["local", "repository"].includes(choices[change.path]))
        unresolved.push(change.path);
      if (choices[change.path] === "local")
        settings[group][field] = change.after;
    } else if (!selected || selected.includes(change.path))
      settings[group][field] = change.after;
  }
  return { settings, conflicts, unresolved, changes };
}
