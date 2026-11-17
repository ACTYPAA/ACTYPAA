export * from "../../../modules/cms/react/media-client";
import { mediaPreview as preview } from "../../../modules/cms/react/media-client";
export const mediaPreview = (url: string) => preview(url, "/uploads/");
