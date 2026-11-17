import { mediaApi as core } from "../../modules/cms/worker/media/api.js";
import { cmsConfig } from "../../src/cms/config.js";
export const mediaApi = (request, env, provider, decode) =>
  core(request, env, provider, cmsConfig, decode);
