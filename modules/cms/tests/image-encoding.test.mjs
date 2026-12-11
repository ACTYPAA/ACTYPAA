import { test } from "node:test";
import assert from "node:assert/strict";
import { canvasWebp } from "../lib/image-encoding.js";
const pixels = { width: 2, height: 1, data: new Uint8ClampedArray(8) };
const context = {
  getImageData: (...args) => {
    assert.deepEqual(args, [0, 0, 2, 1]);
    return pixels;
  },
};
test("native WebP keeps quality and never loads fallback or reads pixel data", async () => {
  const native = new Blob(["webp"], { type: "image/webp" }),
    calls = [];
  const result = await canvasWebp(
    {
      width: 2,
      height: 1,
      toBlob: (done, ...args) => {
        calls.push(args);
        done(native);
      },
    },
    {
      getImageData: () => {
        throw Error("Unexpected pixel read");
      },
    },
    0.82,
    () => {
      throw Error("Unexpected fallback");
    },
  );
  assert.equal(result, native);
  assert.deepEqual(calls, [["image/webp", 0.82]]);
});
test("PNG output, null output, empty output and missing native API use the lazy WebP encoder", async () => {
  for (const native of [
    new Blob(["png"], { type: "image/png" }),
    null,
    new Blob([], { type: "image/webp" }),
    "throws",
    "missing",
  ]) {
    let loaded = 0;
    const output = new Blob(["webp"], { type: "image/webp" });
    const canvas = {
      width: 2,
      height: 1,
      toBlob: (done) => {
        if (native === "throws") throw Error("Unsupported");
        done(native);
      },
    };
    if (native === "missing") delete canvas.toBlob;
    assert.equal(
      await canvasWebp(canvas, context, 0.74, async () => {
        loaded++;
        return {
          encodeWebp: async (data, quality) => {
            assert.equal(data, pixels);
            assert.equal(quality, 0.74);
            return output;
          },
        };
      }),
      output,
    );
    assert.equal(loaded, 1);
  }
});
test("unavailable or failed fallback reports an actionable error without recommending a browser upgrade", async () => {
  for (const loader of [
    async () => {
      throw Error("Blocked");
    },
    async () => ({
      encodeWebp: () => {
        throw Error("Failed");
      },
    }),
    async () => ({
      encodeWebp: () => new Blob(["png"], { type: "image/png" }),
    }),
  ]) {
    await assert.rejects(
      () =>
        canvasWebp(
          { width: 2, height: 1, toBlob: (done) => done(null) },
          context,
          0.82,
          loader,
        ),
      (error) =>
        /Reload the page.*smaller static WebP/.test(error.message) &&
        !error.message.includes("current browser"),
    );
  }
});
