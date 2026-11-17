export { referencesMedia } from "../../modules/cms/worker/media/references.js";
import { uploadedNames as scan } from "../../modules/cms/worker/media/references.js";
export const uploadedNames = (document, origin) =>
  scan(document, origin, "/uploads/");
