import * as core from "../../modules/cms/worker/cms/documents.js";
import { cmsConfig } from "../../src/cms/config.js";
export const parseContent = (collection, text) =>
  core.parseContent(collection, text, cmsConfig);
export const serializeContent = (collection, document) =>
  core.serializeContent(collection, document, cmsConfig);
