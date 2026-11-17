import { z } from "zod";
import { settingsApi as core } from "../../modules/cms/worker/settings/api.js";
import { cmsConfig } from "../../src/cms/config.js";
import { settingsDependency } from "./dependency.js";
export const settingsWriteOptions = {
  programmeSha: z
    .string()
    .regex(/^[a-f0-9]{40}$/)
    .optional(),
  acknowledgeDemonstration: z.boolean().optional(),
};
export const settingsApi = (request, env, provider) =>
  core(
    request,
    env,
    provider,
    cmsConfig,
    {
      ...settingsDependency,
      errorRecord: { programmeError: settingsDependency.loadError },
    },
    settingsWriteOptions,
  );
