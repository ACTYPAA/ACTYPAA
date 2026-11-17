import { conventionDatesChanged } from "../../src/lib/programme.js";
import { readProgramme, validateProgramme } from "./programme.js";
import { ContentError } from "../../modules/cms/worker.js";
export const settingsDependency = {
  changed: (before, after) =>
    conventionDatesChanged(before.convention, after.convention),
  load: async (github, ref) => ({
    programme: await readProgramme(github, ref),
  }),
  loadError:
    "Programme validation is unavailable. Convention date changes cannot be published until it can be loaded.",
  async validate(github, parent, before, after, options) {
    const programme = await readProgramme(github, parent);
    if (options.programmeSha !== programme.sha)
      throw new ContentError(
        409,
        "The programme changed. Load the latest settings and review the convention dates again.",
      );
    validateProgramme(
      programme,
      after.convention,
      options.acknowledgeDemonstration,
    );
  },
};
