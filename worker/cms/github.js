import * as core from "../../modules/cms/worker/cms/github.js";
import { cmsConfig } from "../../src/cms/config.js";
export {
  ContentError,
  classifyDeployment,
} from "../../modules/cms/worker/cms/github.js";
export class GitHubContentProvider extends core.GitHubContentProvider {
  constructor(env, transport) {
    super(env, cmsConfig, transport);
  }
}
export const contentProvider = (env) => core.contentProvider(env, cmsConfig);
