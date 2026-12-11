import { createBuiltWorkspace } from "./helpers/build-workspace.mjs";
// Optional browser regression suite. Builds its own disposable fixture site; requires Playwright.
let chromium;
try {
  ({ chromium } = await import("playwright"));
} catch {
  throw new Error(
    "Install the optional test tool with npm install --no-save --package-lock=false playwright, then npx playwright install chromium.",
  );
}
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { PhotonImage } from "@cf-wasm/photon/node";
import { makeDecoder } from "../worker/media/decoder.js";
import { mediaApi } from "../worker/media/api.js";
import { mediaFilename, webpInfo } from "../src/lib/media.js";
import { ContentError } from "../worker/cms/github.js";
const workspace = await createBuiltWorkspace();
const root = fileURLToPath(new URL("..", import.meta.url)).replace(/\/$/, ""),
  sha = "a".repeat(40),
  commit = "b".repeat(40),
  decode = makeDecoder(PhotonImage);
let items = [],
  content = [],
  uploads = 0,
  deletes = 0;
const imageBytes = new Map();
const provider = {
  list: async () => ({ items, warnings: [] }),
  read: async (name) => {
    const item = items.find((i) => i.name === name);
    if (!item) throw new ContentError(404, "Image missing");
    return { item, bytes: imageBytes.get(name) };
  },
  upload: async (data, image) => {
    uploads++;
    const name = mediaFilename(data.name, data.uploadId);
    if (items.some((i) => i.name === name))
      throw new ContentError(409, "Already uploaded", "duplicate_upload");
    const item = {
      name,
      url: "/uploads/" + name,
      sha,
      revision: commit,
      commitSha: commit,
      alt: data.alt,
      width: image.width,
      height: image.height,
      size: image.bytes.length,
      mime: "image/webp",
      uploadedAt: new Date().toISOString(),
    };
    imageBytes.set(name, image.bytes);
    items.push(item);
    return item;
  },
  update: async (name, sha, alt) => {
    const item = items.find((i) => i.name === name);
    item.alt = alt;
    return { ...item, commitSha: commit };
  },
  references: async (name) =>
    content
      .filter((c) => JSON.stringify(c).includes(name))
      .map((c) => ({ path: "events/" + c.id + ".md" })),
  remove: async (name) => {
    const references = await provider.references(name);
    if (references.length) {
      const error = new ContentError(
        409,
        "Image is used by saved content.",
        "media_in_use",
      );
      error.references = references;
      throw error;
    }
    deletes++;
    items = items.filter((i) => i.name !== name);
    return { commitSha: commit };
  },
};
let origin;
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, origin);
    if (url.pathname.startsWith("/api/admin/media")) {
      const body = await new Promise((resolve, reject) => {
        const chunks = [];
        req.on("data", (c) => chunks.push(c));
        req.on("end", () => resolve(Buffer.concat(chunks)));
        req.on("error", reject);
      });
      const request = new Request(url, {
        method: req.method,
        headers: req.headers,
        body: ["GET", "HEAD"].includes(req.method) ? undefined : body,
      });
      const response = await mediaApi(request, {}, provider, decode);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
      return;
    }
    if (url.pathname.startsWith("/api/admin/content/")) {
      let data;
      if (url.pathname.endsWith("/summary"))
        data = {
          collections: [
            {
              collection: "events",
              total: content.length,
              drafts: content.length,
            },
          ],
          recent: [],
          liveSha: null,
        };
      else if (url.pathname.endsWith("/deployment"))
        data = {
          state: "pending",
          sha: commit,
          message: "Waiting for deployment",
        };
      else if (req.method === "GET")
        data =
          url.pathname.endsWith("/events") ||
          url.pathname.endsWith("/fundraising")
            ? { items: content, warnings: [] }
            : { item: content[0] };
      else {
        const body = await new Promise((r) => {
          let text = "";
          req.on("data", (chunk) => (text += chunk));
          req.on("end", () => r(JSON.parse(text)));
        });
        const item = {
          id: body.id || content[0]?.id || "event",
          sha,
          commitSha: commit,
          metadata: body.metadata,
          body: body.body,
        };
        content = [item];
        data = { item };
      }
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(data));
      return;
    }
    const path = url.pathname;
    const data = await readFile(
      workspace.root +
        "/dist" +
        (path.endsWith("/") ? path + "index.html" : path),
    );
    if (path === "/admin/") {
      const hashes = [
        ...data.toString().matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g),
      ]
        .filter((match) => match[1].trim())
        .map(
          (match) =>
            `'sha256-${createHash("sha256").update(match[1]).digest("base64")}'`,
        )
        .join(" ");
      res.setHeader(
        "Content-Security-Policy",
        `default-src 'self'; script-src 'self' ${url.searchParams.has("blockWasm") ? "" : "'wasm-unsafe-eval'"} ${hashes}; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self';`,
      );
    }
    res.setHeader(
      "Content-Type",
      path.endsWith(".wasm")
        ? "application/wasm"
        : path.endsWith(".js")
          ? "application/javascript"
          : path.endsWith(".css")
            ? "text/css"
            : "text/html",
    );
    res.end(data);
  } catch (error) {
    console.error(error);
    res.statusCode = 500;
    res.end("Test server error");
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const wasmRequests = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.endsWith(".wasm"))
      wasmRequests.push(request.url());
  });
  page.on("dialog", (d) => d.accept());
  await page.goto(origin + "/admin/");
  await page
    .getByRole("button", { name: "Media Library", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Your image library is empty" })
    .waitFor();
  await page
    .getByLabel("Choose image", { exact: true })
    .setInputFiles(root + "/tests/fixtures/media.png");
  await page
    .getByRole("button", { name: "Upload image", exact: true })
    .waitFor();
  assert.equal(uploads, 0);
  await page
    .getByLabel("Default alt text", { exact: true })
    .fill("Artwork with transparent background");
  await page
    .getByRole("button", { name: "Upload image", exact: true })
    .evaluate((el) => {
      el.click();
      el.click();
    });
  await page
    .getByText("Image committed to GitHub.", { exact: false })
    .waitFor();
  assert.equal(uploads, 1);
  assert.equal(items[0].width, 80);
  assert.equal(items[0].height, 40);
  assert.equal(
    decode(imageBytes.get(items[0].name).buffer).data[79 * 4 + 3],
    0,
  );
  await page
    .getByRole("region", { name: "Selected image details" })
    .getByLabel("Default alt text", { exact: true })
    .fill("Updated library description");
  await page.getByRole("button", { name: "Save default description" }).click();
  await page
    .getByText("Default image description saved", { exact: false })
    .waitFor();
  assert.equal(items[0].alt, "Updated library description");
  await page.getByRole("button", { name: "Copy URL" }).click();
  assert.ok(
    (await page.getByLabel("Public image URL").inputValue()).includes(
      "/uploads/",
    ),
  );
  await page.getByRole("button", { name: "Events", exact: true }).click();
  await page.getByRole("button", { name: "Create new" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Art launch");
  await page.getByRole("button", { name: "Generate from title" }).click();
  await page
    .getByLabel("Description", { exact: true })
    .fill("Community gathering");
  await page.getByLabel("Event date", { exact: true }).fill("2027-03-01");
  await page.getByLabel("Markdown", { exact: true }).fill("Unsaved writing");
  await page.getByRole("button", { name: "Choose or upload image" }).click();
  await page.getByRole("dialog", { name: "Choose an image" }).waitFor();
  assert.equal(
    await page
      .getByRole("dialog")
      .evaluate((el) => el.contains(document.activeElement)),
    true,
  );
  await page
    .getByRole("dialog")
    .getByRole("button", { name: items[0].name, exact: false })
    .click();
  await page
    .getByLabel("Alt text for this selection", { exact: true })
    .fill("Per-post artwork description");
  await page.getByRole("button", { name: "Use image", exact: true }).click();
  assert.equal(
    await page.getByLabel("Markdown", { exact: true }).inputValue(),
    "Unsaved writing",
  );
  assert.equal(
    await page.getByLabel("Image alt text", { exact: true }).inputValue(),
    "Per-post artwork description",
  );
  assert.equal(
    await page
      .getByLabel("Image URL or site path", { exact: true })
      .inputValue(),
    items[0].url,
  );
  await page.getByRole("button", { name: "Insert image from library" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: items[0].name, exact: false })
    .click();
  await page.getByRole("button", { name: "Use image", exact: true }).click();
  assert.ok(
    (await page.getByLabel("Markdown", { exact: true }).inputValue()).includes(
      "![",
    ),
  );
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await page.getByText("Draft saved to GitHub.", { exact: false }).waitFor();
  assert.equal(content[0].metadata.imageAlt, "Per-post artwork description");
  assert.equal(content[0].metadata.draft, true);
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.getByRole("button", { name: "Replace image" }).click();
    await page.getByRole("dialog").waitFor();
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
    assert.equal(
      await page
        .getByRole("dialog")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
      true,
    );
    await page.screenshot({
      path: "/tmp/actypaa-media-picker-" + width + ".png",
      fullPage: true,
    });
    await page.getByRole("button", { name: "Close image picker" }).click();
  }
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await page.getByText("Publication commit saved", { exact: false }).waitFor();
  assert.equal(content[0].metadata.draft, false);
  await page
    .getByRole("button", { name: "Media Library", exact: true })
    .click();
  await page.getByRole("button", { name: items[0].name, exact: false }).click();
  await page.getByRole("button", { name: "Delete image", exact: true }).click();
  await page.getByText("events/art-launch.md", { exact: true }).waitFor();
  assert.equal(deletes, 0);
  // Browser optimisation respects dimensions and accepts a real large PNG source.
  const large = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 5000;
    canvas.height = 2000;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "teal";
    ctx.fillRect(0, 0, 2500, 2000);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  await page.getByLabel("Choose image", { exact: true }).setInputFiles({
    name: "Large poster.png",
    mimeType: "image/png",
    buffer: Buffer.from(large, "base64"),
  });
  await page
    .getByRole("button", { name: "Upload image", exact: true })
    .waitFor();
  await page
    .getByLabel("Default alt text", { exact: true })
    .first()
    .fill("Large resized artwork");
  await page.getByRole("button", { name: "Upload image", exact: true }).click();
  await page
    .getByText("Image committed to GitHub.", { exact: false })
    .waitFor();
  assert.equal(items[1].width, 2000);
  assert.equal(items[1].height, 800);
  assert.ok(items[1].size <= 750 * 1024);
  await page.getByLabel("Choose image", { exact: true }).setInputFiles({
    name: "unsafe.png",
    mimeType: "image/png",
    buffer: Buffer.from("<svg onload=alert(1)></svg>"),
  });
  await page
    .getByRole("alert")
    .getByText("Invalid or unsupported image.", { exact: false })
    .waitFor();
  assert.equal(uploads, 2);
  const jpeg = await readFile(root + "/tests/fixtures/media.jpeg");
  await page
    .getByRole("region", { name: "Upload an image" })
    .evaluate((el, data) => {
      const transfer = new DataTransfer();
      transfer.items.add(
        new File([Uint8Array.from(data)], "Event flyer.jpg", {
          type: "image/jpeg",
        }),
      );
      el.dispatchEvent(
        new DragEvent("drop", { bubbles: true, dataTransfer: transfer }),
      );
    }, Array.from(jpeg));
  await page
    .getByRole("button", { name: "Upload image", exact: true })
    .waitFor();
  await page
    .getByRole("button", { name: "Discard upload", exact: true })
    .click();
  assert.equal(uploads, 2);
  await page.getByRole("button", { name: "Fundraising", exact: true }).click();
  await page.getByRole("button", { name: "Create new" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Convention appeal");
  await page.getByRole("button", { name: "Generate from title" }).click();
  await page
    .getByLabel("Description", { exact: true })
    .fill("Support our convention");
  await page.getByLabel("Fundraising target (AUD)").fill("5000");
  await page.getByRole("button", { name: "Choose or upload image" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: items[0].name, exact: false })
    .click();
  await page.getByRole("button", { name: "Use image", exact: true }).click();
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await page.getByText("Draft saved to GitHub.", { exact: false }).waitFor();
  assert.equal(content[0].metadata.target, 5000);
  assert.equal(content[0].metadata.image, items[0].url);
  assert.equal(content[0].metadata.imageAlt, items[0].alt);

  // Preserve compliant WebP bytes: native canvas and the Wasm encoder must both stay unused.
  await page
    .getByRole("button", { name: "Media Library", exact: true })
    .click();
  await page.getByText("2 images shown", { exact: true }).waitFor();
  const existingWebp = Buffer.from(
    webpInfo(
      new Uint8Array(await readFile(root + "/tests/fixtures/media.webp")),
    ).clean,
  );
  await page.evaluate(() => {
    window.__nativeToBlob = HTMLCanvasElement.prototype.toBlob;
    window.__webpCalls = 0;
    HTMLCanvasElement.prototype.toBlob = function (...args) {
      window.__webpCalls++;
      return window.__nativeToBlob.apply(this, args);
    };
  });
  await page.getByLabel("Choose image", { exact: true }).setInputFiles({
    name: "Existing.webp",
    mimeType: "image/webp",
    buffer: existingWebp,
  });
  await page
    .getByRole("button", { name: "Upload image", exact: true })
    .waitFor();
  assert.equal(await page.evaluate(() => window.__webpCalls), 0);
  await page.getByRole("button", { name: "Upload image", exact: true }).click();
  await page
    .getByText("Image committed to GitHub.", { exact: false })
    .waitFor();
  assert.deepEqual(Buffer.from(imageBytes.get(items[2].name)), existingWebp);

  // WebKit-style canvas PNG fallback. Use the real dynamically-loaded Wasm codec under CSP.
  assert.equal(
    wasmRequests.length,
    0,
    "Native and compliant WebP paths must not fetch the fallback",
  );
  await page.evaluate(() => {
    window.__activeImageUrls = new Set();
    const createUrl = URL.createObjectURL.bind(URL),
      revokeUrl = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      const url = createUrl(blob);
      window.__activeImageUrls.add(url);
      return url;
    };
    URL.revokeObjectURL = (url) => {
      window.__activeImageUrls.delete(url);
      revokeUrl(url);
    };
    window.__closedBitmaps = 0;
    window.__nativeCalls = [];
    const originalBitmap = window.createImageBitmap;
    window.createImageBitmap = async (...args) => {
      const bitmap = await originalBitmap(...args),
        close = bitmap.close.bind(bitmap);
      bitmap.close = () => {
        window.__closedBitmaps++;
        close();
      };
      return bitmap;
    };
    HTMLCanvasElement.prototype.toBlob = function (done, type, quality) {
      window.__nativeCalls.push([type, quality]);
      window.__lastCanvas = this;
      return window.__nativeToBlob.call(this, done, "image/png");
    };
  });
  await page
    .getByLabel("Choose image", { exact: true })
    .setInputFiles(root + "/tests/fixtures/media.png");
  await page
    .getByRole("button", { name: "Upload image", exact: true })
    .waitFor();
  await page.getByRole("button", { name: "Upload image", exact: true }).click();
  await page
    .getByText("Image committed to GitHub.", { exact: false })
    .waitFor();
  const fallback = items[3],
    rgba = decode(imageBytes.get(fallback.name).buffer);
  assert.equal(fallback.mime, "image/webp");
  assert.equal(fallback.width, 80);
  assert.equal(fallback.height, 40);
  assert.equal(rgba.data[79 * 4 + 3], 0);
  assert.ok(fallback.size <= 750 * 1024);
  assert.ok(wasmRequests.length > 0);
  assert.ok(wasmRequests.every((url) => new URL(url).origin === origin));
  assert.deepEqual(await page.evaluate(() => window.__nativeCalls), [
    ["image/webp", 0.82],
  ]);
  assert.equal(await page.evaluate(() => window.__closedBitmaps), 1);
  assert.equal(await page.evaluate(() => window.__lastCanvas.width), 0);
  assert.equal(await page.evaluate(() => window.__lastCanvas.height), 0);

  // Null native output uses the already initialized codec too; no duplicate Wasm load.
  const wasmCount = wasmRequests.length;
  await page.evaluate(() => {
    HTMLCanvasElement.prototype.toBlob = function (done) {
      done(null);
    };
  });
  await page.getByLabel("Choose image", { exact: true }).setInputFiles({
    name: "Fallback.jpg",
    mimeType: "image/jpeg",
    buffer: jpeg,
  });
  await page
    .getByRole("button", { name: "Upload image", exact: true })
    .waitFor();
  await page
    .getByRole("button", { name: "Discard upload", exact: true })
    .click();
  assert.equal(wasmRequests.length, wasmCount);
  await page.waitForFunction(() => window.__activeImageUrls.size === 0);
  await page
    .getByLabel("Choose image", { exact: true })
    .setInputFiles({
      name: "Too large.png",
      mimeType: "image/png",
      buffer: Buffer.alloc(12 * 1024 * 1024 + 1),
    });
  await page
    .getByText("Choose an image smaller than 12 MiB.", { exact: true })
    .waitFor();
  assert.equal(uploads, 4);
  // CSP blocks compilation rather than falling back to JavaScript eval or unsafe policy changes.
  const blocked = await browser.newPage();
  try {
    await blocked.goto(origin + "/admin/?blockWasm=1");
    await blocked
      .getByRole("button", { name: "Media Library", exact: true })
      .click();
    await blocked.getByText("4 images shown", { exact: true }).waitFor();
    await blocked.evaluate(() => {
      const original = HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob = function (done) {
        return original.call(this, done, "image/png");
      };
    });
    await blocked
      .getByLabel("Choose image", { exact: true })
      .setInputFiles(root + "/tests/fixtures/media.png");
    await blocked
      .getByText("Image optimisation could not finish.", { exact: false })
      .waitFor();
    assert.equal(uploads, 4);
  } finally {
    await blocked.close();
  }
  assert.deepEqual(errors, []);
  console.log(
    "PASS: actual browser optimisation and server pixel validation, transparency, one upload per double click, descriptions, URL copying, featured and Markdown selection, unsaved text preservation, draft/publish, deletion protection, mobile modal/focus, 5000px resizing, native/lazy Wasm encoding under CSP, transparent PNG fallback, byte-preserving WebP, input limits and resource cleanup.",
  );
} finally {
  await browser.close();
  await new Promise((r) => server.close(r));
  await workspace.dispose();
}
