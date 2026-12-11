// Loaded only when canvas cannot encode WebP. Vite emits same-origin hashed Wasm assets.
import encode, { init } from "@jsquash/webp/encode.js";
import wasmUrl from "@jsquash/webp/codec/enc/webp_enc.wasm?url";
import simdWasmUrl from "@jsquash/webp/codec/enc/webp_enc_simd.wasm?url";
let ready: Promise<unknown> | undefined;
export async function encodeWebp(
  pixels: ImageData,
  quality: number,
): Promise<Blob> {
  ready ??= init({
    locateFile: (name: string) =>
      name.endsWith("_simd.wasm") ? simdWasmUrl : wasmUrl,
  }).catch((error) => {
    ready = undefined; // A failed download or blocked initialization can be retried.
    throw error;
  });
  await ready;
  return new Blob(
    [
      await encode(pixels, {
        quality: quality * 100,
        alpha_quality: 100,
        thread_level: 0,
      }),
    ],
    { type: "image/webp" },
  );
}
