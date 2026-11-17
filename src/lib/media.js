export * from "../../modules/cms/lib/media.js";
import { mediaUrl as url } from "../../modules/cms/lib/media.js";
export const mediaUrl = (name) => url(name, "/uploads/");
