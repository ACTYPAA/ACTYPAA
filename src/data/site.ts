import document from "./site.json";
import programmeDocument from "./programme.json";
import { programmeSchema, assertProgrammeDates } from "../lib/programme.js";
import { settingsSchema, conventionDate } from "../lib/settings.js";
// Public pages read only the checked-out JSON at build time, never the admin API.
export const site = settingsSchema.parse(document);
export const programme = programmeSchema.parse(programmeDocument);
assertProgrammeDates(programme, site.convention);
export const conventionWhen = conventionDate(site.convention);
