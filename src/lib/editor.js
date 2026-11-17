import * as core from "../../modules/cms/lib/editor.js";
export { formatMarkdown, commitState } from "../../modules/cms/lib/editor.js";
const prefix = "actypaa:recovery:v1:";
export const recoveryKey = (id) => core.recoveryKey(id, prefix);
export const readRecovery = (storage, id) =>
  core.readRecovery(storage, id, prefix);
export const writeRecovery = (storage, id, post, baseline) =>
  core.writeRecovery(storage, id, post, baseline, prefix);
export const clearRecovery = (storage, id) =>
  core.clearRecovery(storage, id, prefix);
