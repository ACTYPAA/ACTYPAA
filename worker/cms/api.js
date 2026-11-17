import { liveRevision } from "../revision.js";
import * as core from "../../modules/cms/worker/cms/api.js";
import { cmsConfig } from "../../src/cms/config.js";
export { boundedJson } from "../../modules/cms/worker/cms/api.js";
export const contentApi = (request, env, provider) =>
  core.contentApi(request, env, provider, cmsConfig, liveRevision);
export const saveContent = (provider, origin, collection, id, document, sha) =>
  core.saveContent(provider, origin, collection, id, document, sha, cmsConfig);
