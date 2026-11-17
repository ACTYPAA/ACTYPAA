import { GitHubMediaProvider as Core } from "../../modules/cms/worker/media/provider.js";
import { cmsConfig } from "../../src/cms/config.js";
export { base64, unbase64 } from "../../modules/cms/worker/media/provider.js";
export class GitHubMediaProvider extends Core {
  constructor(github) {
    super(github, cmsConfig);
  }
}
