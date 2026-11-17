import { createCmsPlatform } from "../modules/cms/worker.js";
import { cmsConfig } from "../src/cms/config.js";
import { settingsDependency } from "./settings/dependency.js";
import { settingsWriteOptions } from "./settings/api.js";
import { liveRevision } from "./revision.js";
let platform;
export function createHostCms(authorise, isAllowedEmail) {
  return (platform ||= createCmsPlatform({
    config: cmsConfig,
    authorise,
    isAllowedEmail,
    settingsDependency: {
      ...settingsDependency,
      errorRecord: { programmeError: settingsDependency.loadError },
    },
    settingsWriteOptions,
    revision: liveRevision,
  }));
}
