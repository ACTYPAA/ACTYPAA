import * as core from "../../modules/cms/worker/cms/plugin.js";
import { cmsConfig } from "../../src/cms/config.js";
export const pluginServer = (provider, origin, scopes) =>
  core.pluginServer(provider, origin, scopes, cmsConfig);
export const pluginApi = (request, env, authorised) =>
  core.pluginApi(request, env, authorised, cmsConfig);
