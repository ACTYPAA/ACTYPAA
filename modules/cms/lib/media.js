import { z } from "zod";
import { slugify } from "./content.js";
export const MAX_MEDIA_BYTES = 750 * 1024;
export const MAX_MEDIA_SIDE = 2000;
export const MAX_MEDIA_PIXELS = 4_000_000;
export const MAX_SOURCE_BYTES = 12 * 1024 * 1024;
export const mediaName = z
  .string()
  .max(150)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*\.webp$/);
export const altSchema = z.string().trim().max(500);
export function mediaFilename(name, id) {
  z.uuid().parse(id);
  const stem =
    slugify(name.replace(/\.[^.]*$/, ""))
      .slice(0, 64)
      .replace(/-$/, "") || "image";
  return mediaName.parse(`${stem}-${id}.webp`);
}
export const mediaUrl = (name, prefix) => `${prefix}${mediaName.parse(name)}`;
const tag = (bytes, start) =>
  String.fromCharCode(...bytes.subarray(start, start + 4));
const bad = () => {
  throw new Error(
    "Invalid or unsupported image. Choose a static JPEG, PNG or WebP image.",
  );
};
export function sourceInfo(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (
    bytes.length >= 24 &&
    bytes[0] === 137 &&
    tag(bytes, 1) === "PNG\r" &&
    bytes[5] === 10 &&
    bytes[6] === 26 &&
    bytes[7] === 10 &&
    tag(bytes, 12) === "IHDR"
  ) {
    let offset = 8;
    while (offset + 12 <= bytes.length) {
      const size = view.getUint32(offset);
      if (offset + 12 + size > bytes.length) bad();
      if (tag(bytes, offset + 4) === "acTL") bad();
      offset += size + 12;
    }
    return {
      width: view.getUint32(16),
      height: view.getUint32(20),
      type: "image/png",
    };
  }
  if (
    bytes.length >= 12 &&
    tag(bytes, 0) === "RIFF" &&
    tag(bytes, 8) === "WEBP"
  )
    return { ...webpInfo(bytes, MAX_SOURCE_BYTES), type: "image/webp" };
  if (bytes[0] === 255 && bytes[1] === 216) {
    let offset = 2;
    while (offset + 4 <= bytes.length) {
      if (bytes[offset++] !== 255) bad();
      while (bytes[offset] === 255) offset++;
      const marker = bytes[offset++];
      if (marker === 0xda || marker === 0xd9) break;
      const size = view.getUint16(offset);
      if (size < 2 || offset + size > bytes.length) bad();
      if ([0xc0, 0xc1, 0xc2].includes(marker)) {
        if (size < 8) bad();
        return {
          width: view.getUint16(offset + 5),
          height: view.getUint16(offset + 3),
          type: "image/jpeg",
        };
      }
      offset += size;
    }
  }
  return bad();
}
// Bounds are checked before allocating decoded pixels. Strip metadata from accepted WebP containers.
export function webpInfo(bytes, maximum = MAX_MEDIA_BYTES) {
  if (
    bytes.length < 20 ||
    bytes.length > maximum ||
    tag(bytes, 0) !== "RIFF" ||
    tag(bytes, 8) !== "WEBP"
  )
    bad();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(4, true) + 8 !== bytes.length) bad();
  let width = 0,
    height = 0,
    canvasWidth = 0,
    canvasHeight = 0,
    frames = 0,
    offset = 12;
  const chunks = [];
  while (offset < bytes.length) {
    if (offset + 8 > bytes.length) bad();
    const kind = tag(bytes, offset),
      length = view.getUint32(offset + 4, true),
      end = offset + 8 + length + (length % 2);
    if (end > bytes.length || length === 0) bad();
    const start = offset + 8;
    if (kind === "VP8X") {
      if (
        offset !== 12 ||
        length !== 10 ||
        bytes[start] & 0xc3 ||
        bytes[start + 1] ||
        bytes[start + 2] ||
        bytes[start + 3]
      )
        bad();
      canvasWidth =
        1 +
        bytes[start + 4] +
        (bytes[start + 5] << 8) +
        (bytes[start + 6] << 16);
      canvasHeight =
        1 +
        bytes[start + 7] +
        (bytes[start + 8] << 8) +
        (bytes[start + 9] << 16);
    } else if (kind === "VP8 ") {
      if (
        length < 10 ||
        bytes[start] & 1 ||
        bytes[start + 3] !== 0x9d ||
        bytes[start + 4] !== 1 ||
        bytes[start + 5] !== 0x2a
      )
        bad();
      width = view.getUint16(start + 6, true) & 0x3fff;
      height = view.getUint16(start + 8, true) & 0x3fff;
      frames++;
    } else if (kind === "VP8L") {
      if (length < 5 || bytes[start] !== 0x2f || bytes[start + 4] & 0xe0) bad();
      const bits = view.getUint32(start + 1, true);
      width = (bits & 0x3fff) + 1;
      height = ((bits >>> 14) & 0x3fff) + 1;
      frames++;
    } else if (!["ALPH", "ICCP", "EXIF", "XMP "].includes(kind)) bad();
    if (!["ICCP", "EXIF", "XMP "].includes(kind)) {
      const chunk = bytes.slice(offset, end);
      if (kind === "VP8X") chunk[8] &= 0x10;
      chunks.push(chunk);
    }
    offset = end;
  }
  if (
    frames !== 1 ||
    width < 1 ||
    height < 1 ||
    (canvasWidth && (canvasWidth !== width || canvasHeight !== height))
  )
    bad();
  const clean = new Uint8Array(
    12 + chunks.reduce((n, chunk) => n + chunk.length, 0),
  );
  clean.set(bytes.subarray(0, 12));
  new DataView(clean.buffer).setUint32(4, clean.length - 8, true);
  offset = 12;
  for (const chunk of chunks) {
    clean.set(chunk, offset);
    offset += chunk.length;
  }
  return { width, height, clean };
}
export function boundedDimensions(
  width,
  height,
  maxSide = MAX_MEDIA_SIDE,
  maxPixels = MAX_MEDIA_PIXELS,
) {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    width > maxSide ||
    height > maxSide ||
    width * height > maxPixels
  )
    throw new Error(
      `Image dimensions exceed the allowed limit (${maxSide}px per side).`,
    );
}
export function markdownImage(url, alt) {
  // Markdown punctuation in alt text must not create links/HTML or extra images.
  return `![${alt.replace(/[\\[\]<>\r\n]/g, (char) => (char === "\r" || char === "\n" ? " " : `\\${char}`))}](${url})`;
}
