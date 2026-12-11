// Native canvas is preferred. Injecting the lazy loader keeps unsupported-browser paths testable.
export async function canvasWebp(canvas, context, quality, loadEncoder) {
  let blob;
  try {
    blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/webp", quality),
    );
  } catch {
    /* Missing/failed native encoding uses the same fallback as PNG output. */
  }
  if (blob?.type === "image/webp" && blob.size > 0) return blob;
  try {
    const { encodeWebp } = await loadEncoder();
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    const result = await encodeWebp(pixels, quality);
    if (result?.type !== "image/webp" || !result.size)
      throw Error("Invalid encoder output");
    return result;
  } catch {
    throw Error(
      "Image optimisation could not finish. Reload the page and try again, or export a smaller static WebP image before uploading. If this continues, ask a site administrator to check image encoder loading.",
    );
  }
}
