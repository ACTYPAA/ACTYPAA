import {
  webpInfo,
  boundedDimensions,
  MAX_MEDIA_BYTES,
} from "../../src/lib/media.js";
import { ContentError } from "../cms/github.js";
export async function validateImage(bytes, decode) {
  if (bytes.length > MAX_MEDIA_BYTES)
    throw new ContentError(413, "Optimised images must be 750 KiB or smaller.");
  let info;
  try {
    info = webpInfo(bytes);
    boundedDimensions(info.width, info.height);
    const pixels = await decode(info.clean.buffer);
    if (
      !pixels ||
      pixels.width !== info.width ||
      pixels.height !== info.height ||
      pixels.data.length !== info.width * info.height * 4
    )
      throw Error("Invalid pixels");
  } catch {
    throw new ContentError(
      400,
      "Invalid image. Upload a static, decodable WebP image no larger than 2000 × 2000 pixels.",
    );
  }
  return {
    bytes: info.clean,
    width: info.width,
    height: info.height,
    mime: "image/webp",
  };
}
