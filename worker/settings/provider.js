import { GitHubSettingsProvider as Core } from "../../modules/cms/worker/settings/provider.js";
import { cmsConfig } from "../../src/cms/config.js";
import { settingsDependency } from "./dependency.js";
export const SETTINGS_PATH = cmsConfig.settings.path;
export class GitHubSettingsProvider extends Core {
  constructor(github) {
    super(github, cmsConfig, settingsDependency);
  }
  save(settings, sha, options = {}) {
    return super.save(settings, sha, {
      ...options,
      baseline:
        options.baseline ||
        (options.baselineConvention
          ? { convention: options.baselineConvention }
          : undefined),
    });
  }
}
