import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { makeDecoder } from "../worker/media/decoder.js";
import { validateImage } from "../worker/media/image.js";
import {
  mediaFilename,
  mediaName,
  sourceInfo,
  webpInfo,
  MAX_MEDIA_BYTES,
  markdownImage,
} from "../src/lib/media.js";
import { referencesMedia, uploadedNames } from "../worker/media/references.js";
import {
  GitHubMediaProvider,
  base64,
  unbase64,
} from "../worker/media/provider.js";
import { ContentError } from "../worker/cms/github.js";
import { mediaApi } from "../worker/media/api.js";
import worker from "../worker/index.js";
const bytes = new Uint8Array(
  await readFile(new URL("fixtures/media.webp", import.meta.url)),
);
const { PhotonImage } = await import("@cf-wasm/photon/node");
const decode = makeDecoder(PhotonImage);
const uuid = "a2b3c4d5-1234-4234-8234-123456789abc",
  sha = "a".repeat(40),
  filename = mediaFilename("Community Poster.png", uuid);
function request(method, path = "", body, origin = "https://example.com") {
  return new Request(
    "https://example.com/api/admin/media" + (path ? "/" + path : ""),
    {
      method,
      headers: { "Content-Type": "application/json", Origin: origin },
      body: body ? JSON.stringify(body) : undefined,
    },
  );
}
const payload = {
  name: "Community Poster.png",
  uploadId: uuid,
  alt: "Community poster",
  content: base64(bytes),
};
function fakeGit() {
  let count = 100;
  const fresh = () => (++count).toString(16).padStart(40, "0");
  const state = {
    head: sha,
    files: new Map(),
    blobs: new Map(),
    content: [],
    calls: [],
    tree: null,
    commit: null,
    commits: [],
    race: false,
    failScan: false,
  };
  function put(path, content) {
    const id = fresh();
    const data = new TextEncoder().encode(content);
    state.files.set(path, { sha: id, size: data.length });
    state.blobs.set(id, data);
    return id;
  }
  const git = {
    env: { GITHUB_OWNER: "owner", GITHUB_REPO: "repo", GITHUB_BRANCH: "main" },
    async token() {
      return "test-token";
    },
    async request(url, options = {}) {
      const method = options.method || "GET",
        body = options.body ? JSON.parse(options.body) : null;
      state.calls.push({ url, method, body });
      if (url.includes("/git/ref/heads/"))
        return { object: { sha: state.head } };
      if (url.includes("/contents/public/uploads?")) {
        const entries = [...state.files]
          .filter(([path]) => path.startsWith("public/uploads/"))
          .map(([path, file]) => ({
            name: path.slice(15),
            type: "file",
            ...file,
          }));
        if (!entries.length) throw new ContentError(404, "Not found");
        return entries;
      }
      if (url.includes("/git/blobs/") && method === "GET") {
        const data = state.blobs.get(url.split("/").pop());
        if (!data) throw new ContentError(404, "Blob not found");
        return { size: data.length, encoding: "base64", content: base64(data) };
      }
      if (url.endsWith("/git/blobs") && method === "POST") {
        const id = fresh();
        state.blobs.set(id, unbase64(body.content));
        return { sha: id };
      }
      if (url.includes("/git/trees/") && method === "GET") {
        if (state.failScan) throw new ContentError(502, "Scan unavailable");
        return { truncated: false, tree: state.content };
      }
      if (url.includes("/git/commits/") && method === "GET")
        return { tree: { sha: sha } };
      if (url.endsWith("/git/trees") && method === "POST") {
        state.tree = body;
        return { sha: fresh() };
      }
      if (url.endsWith("/git/commits") && method === "POST") {
        state.commit = { ...body, sha: fresh() };
        return { sha: state.commit.sha };
      }
      if (url.includes("/git/refs/heads/") && method === "PATCH") {
        assert.equal(body.force, false);
        if (state.race || state.commit.parents[0] !== state.head)
          throw new ContentError(409, "Branch changed");
        for (const node of state.tree.tree) {
          if (node.sha === null) {
            state.files.delete(node.path);
            continue;
          }
          let id = node.sha;
          if (node.content !== undefined) {
            id = fresh();
            state.blobs.set(id, new TextEncoder().encode(node.content));
          }
          state.files.set(node.path, {
            sha: id,
            size: state.blobs.get(id).length,
          });
        }
        state.head = body.sha;
        state.commits.push(state.commit);
        return { object: { sha: body.sha } };
      }
      throw Error("Unexpected GitHub request " + method + " " + url);
    },
  };
  function content(path, text) {
    const id = fresh(),
      data = new TextEncoder().encode(text);
    state.blobs.set(id, data);
    state.content.push({
      path,
      type: "blob",
      mode: "100644",
      sha: id,
      size: data.length,
    });
  }
  return { state, git, provider: new GitHubMediaProvider(git), content, put };
}
test("real WebP pixels decode and preserve transparency", async () => {
  const image = await validateImage(bytes, decode);
  assert.equal(image.width, 80);
  assert.equal(image.height, 40);
  const pixels = decode(image.bytes.buffer);
  assert.equal(pixels.data[3], 255);
  assert.equal(pixels.data[79 * 4 + 3], 0);
});
test("source types come from bytes, not file extension or claimed MIME", async () => {
  for (const [extension, mime] of [
    ["jpeg", "image/jpeg"],
    ["png", "image/png"],
    ["webp", "image/webp"],
  ]) {
    const info = sourceInfo(
      new Uint8Array(
        await readFile(new URL("fixtures/media." + extension, import.meta.url)),
      ),
    );
    assert.equal(info.type, mime);
    assert.equal(info.width, 80);
  }
  for (const value of [
    '<svg onload="alert(1)"></svg>',
    "<html>hello</html>",
    "GIF89a",
  ])
    assert.throws(() => sourceInfo(new TextEncoder().encode(value)));
});
test("malformed containers and pixel streams fail authoritative validation", async () => {
  await assert.rejects(
    () => validateImage(bytes.subarray(0, 15), decode),
    (e) => e.status === 400,
  );
  let offset = 12;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  while (
    new TextDecoder().decode(bytes.subarray(offset, offset + 4)) !== "VP8 "
  )
    offset +=
      8 +
      view.getUint32(offset + 4, true) +
      (view.getUint32(offset + 4, true) % 2);
  const malformed = bytes.slice(0, offset + 18);
  new DataView(malformed.buffer).setUint32(4, malformed.length - 8, true);
  new DataView(malformed.buffer).setUint32(offset + 4, 10, true);
  await assert.rejects(
    () => validateImage(malformed, decode),
    (e) => e.status === 400,
  );
  const appended = new Uint8Array(bytes.length + 10);
  appended.set(bytes);
  await assert.rejects(
    () => validateImage(appended, decode),
    (e) => e.status === 400,
  );
  const spoof = new Uint8Array(30);
  spoof.set(new TextEncoder().encode("RIFF"));
  new DataView(spoof.buffer).setUint32(4, 22, true);
  spoof.set(new TextEncoder().encode("WEBPVP8L"), 8);
  new DataView(spoof.buffer).setUint32(16, 9, true);
  spoof[20] = 0x2f;
  await assert.rejects(
    () => validateImage(spoof, decode),
    (e) => e.status === 400,
  );
});
test("size and dimension limits run before decoding", async () => {
  let called = false;
  const never = async () => {
    called = true;
    throw Error("Must not decode");
  };
  await assert.rejects(
    () => validateImage(new Uint8Array(MAX_MEDIA_BYTES + 1), never),
    (e) => e.status === 413,
  );
  const oversized = bytes.slice();
  const view = new DataView(oversized.buffer);
  if (new TextDecoder().decode(oversized.subarray(12, 16)) === "VP8X") {
    oversized[24] = 255;
    oversized[25] = 255;
    oversized[26] = 0;
  }
  await assert.rejects(
    () => validateImage(oversized, never),
    (e) => e.status === 400,
  );
  assert.equal(called, false);
});
test("unneeded metadata is stripped while image pixels remain decodable", async () => {
  const info = webpInfo(bytes);
  const extra = new Uint8Array(bytes.length + 12);
  extra.set(bytes);
  extra.set(new TextEncoder().encode("EXIF"), bytes.length);
  new DataView(extra.buffer).setUint32(bytes.length + 4, 4, true);
  extra.set([1, 2, 3, 4], bytes.length + 8);
  new DataView(extra.buffer).setUint32(4, extra.length - 8, true);
  extra[20] |= 8;
  const clean = await validateImage(extra, decode);
  assert.equal(clean.bytes.length, info.clean.length);
  assert.equal(clean.width, 80);
});
test("filenames are sanitised, unique and cannot traverse paths", () => {
  assert.equal(
    mediaFilename("../../ Héllo poster <script>.png", uuid),
    "hello-poster-script-" + uuid + ".webp",
  );
  assert.notEqual(
    mediaFilename("poster.png", uuid),
    mediaFilename("poster.png", "b2b3c4d5-1234-4234-8234-123456789abc"),
  );
  for (const name of [
    "../photo.webp",
    "photo.svg",
    "photo.html",
    "a/b.webp",
    "%2e%2e.webp",
    "A.webp",
    "photo.webp.js",
    "",
  ])
    assert.equal(mediaName.safeParse(name).success, false);
  assert.throws(() => mediaFilename("poster.png", "../../a"));
});
test("upload creates an atomic image+metadata commit on the configured branch", async () => {
  const fake = fakeGit();
  const image = await validateImage(bytes, decode);
  const item = await fake.provider.upload(payload, image);
  assert.equal(item.name, filename);
  assert.equal(item.url, "/uploads/" + filename);
  assert.equal(fake.state.commits.length, 1);
  assert.match(fake.state.commits[0].message, /cms: upload media/);
  assert.deepEqual(
    fake.state.tree.tree.map((node) => node.path),
    ["public/uploads/" + filename, "public/uploads/_media.json"],
  );
  const list = await fake.provider.list();
  assert.equal(list.items[0].alt, payload.alt);
  assert.equal(list.items[0].width, 80);
  assert.equal(list.items[0].revision, item.commitSha);
  const preview = await fake.provider.read(filename);
  assert.deepEqual(preview.bytes, image.bytes);
});
test("duplicate upload retries never overwrite an existing file", async () => {
  const fake = fakeGit(),
    image = await validateImage(bytes, decode);
  await fake.provider.upload(payload, image);
  await assert.rejects(
    () => fake.provider.upload(payload, image),
    (e) => e.status === 409 && e.code === "duplicate_upload",
  );
  assert.equal(fake.state.commits.length, 1);
});
test("description edits are version checked and preserve image bytes", async () => {
  const fake = fakeGit();
  const item = await fake.provider.upload(
    payload,
    await validateImage(bytes, decode),
  );
  const revised = await fake.provider.update(
    filename,
    item.sha,
    "Another description",
    item.revision,
  );
  assert.equal(revised.sha, item.sha);
  assert.equal(revised.alt, "Another description");
  await assert.rejects(
    () =>
      fake.provider.update(
        filename,
        item.sha,
        "Stale description",
        item.revision,
      ),
    (e) => e.status === 409,
  );
});
test("references include drafts, absolute/encoded URLs, Markdown and malformed documents", () => {
  for (const text of [
    `image: /uploads/${filename}\ndraft: true`,
    `![poster](https://example.com/uploads/${filename})`,
    `[art]: /uploads/${encodeURIComponent(filename).replaceAll("-", "%2D")}`,
    `broken yaml [[[\n/uploads/${filename}`,
    `image: "\\u002fuploads\\u002f${filename}"`,
  ])
    assert.equal(referencesMedia(text, filename), true);
  assert.equal(referencesMedia("No image here", filename), false);
  assert.deepEqual(
    uploadedNames(
      {
        metadata: { image: "/uploads/" + filename },
        body: `![alt](/uploads/${filename})`,
      },
      "https://example.com",
    ),
    [filename],
  );
  assert.deepEqual(
    uploadedNames(
      {
        metadata: { image: "https://another.example/uploads/" + filename },
        body: "",
      },
      "https://example.com",
    ),
    [],
  );
});
test("referenced and unreadable content blocks deletion without a repository commit", async () => {
  const fake = fakeGit();
  const item = await fake.provider.upload(
    payload,
    await validateImage(bytes, decode),
  );
  fake.content(
    "src/content/events/nested/draft.md",
    `---\ndraft: true\nimage: /uploads/${filename}\n---`,
  );
  await assert.rejects(
    () => fake.provider.remove(filename, item.sha),
    (e) =>
      e.code === "media_in_use" &&
      e.references[0].path === "events/nested/draft.md",
  );
  assert.equal(fake.state.commits.length, 1);
  fake.state.failScan = true;
  await assert.rejects(() => fake.provider.remove(filename, item.sha));
  assert.equal(fake.state.commits.length, 1);
});
test("deletion commits only allowlisted paths and removes metadata atomically", async () => {
  const fake = fakeGit();
  const item = await fake.provider.upload(
    payload,
    await validateImage(bytes, decode),
  );
  const result = await fake.provider.remove(filename, item.sha);
  assert.equal(fake.state.commits.length, 2);
  assert.equal(result.commitSha, fake.state.head);
  assert.equal((await fake.provider.list()).items.length, 0);
  await assert.rejects(
    () =>
      fake.provider.commit(
        { head: sha },
        [{ path: "src/pages/index.astro", sha: null }],
        "bad",
      ),
    (e) => e.status === 400,
  );
});
test("branch conflicts preserve existing branch state; interrupted writes are not retried", async () => {
  const fake = fakeGit();
  fake.state.race = true;
  await assert.rejects(
    async () =>
      fake.provider.upload(payload, await validateImage(bytes, decode)),
    (e) => e.status === 409,
  );
  assert.equal(fake.state.head, sha);
  assert.equal(fake.state.commits.length, 0);
  let writes = 0;
  fake.provider.commit = async () => {
    writes++;
    throw new ContentError(502, "Result uncertain", "uncertain_write");
  };
  await assert.rejects(async () =>
    fake.provider.upload(payload, await validateImage(bytes, decode)),
  );
  assert.equal(writes, 1);
});
test("media API enforces origin, JSON limits, formats, path and predictable errors", async () => {
  const fake = fakeGit();
  assert.equal(
    (
      await mediaApi(
        request("POST", "", payload, "https://evil.example"),
        {},
        fake.provider,
        decode,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await mediaApi(
        request("POST", "", {
          ...payload,
          content: base64(new TextEncoder().encode("<svg/>")),
        }),
        {},
        fake.provider,
        decode,
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await mediaApi(
        request("POST", "", { ...payload, content: "a".repeat(1100001) }),
        {},
        fake.provider,
        decode,
      )
    ).status,
    413,
  );
  assert.equal(
    (
      await mediaApi(
        request("DELETE", "photo.svg", { sha }),
        {},
        fake.provider,
        decode,
      )
    ).status,
    404,
  );
  assert.equal(
    (await mediaApi(request("POST", "", payload), {}, fake.provider, decode))
      .status,
    201,
  );
  const result = await mediaApi(
    request("GET", filename + "/preview"),
    {},
    fake.provider,
    decode,
  );
  assert.equal(result.headers.get("Content-Type"), "image/webp");
  assert.equal(result.headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(result.headers.get("Cache-Control"), "no-store");
  fake.state.failScan = true;
  assert.equal(
    (
      await mediaApi(
        request("DELETE", filename, {
          sha: (await fake.provider.list()).items[0].sha,
        }),
        {},
        fake.provider,
        decode,
      )
    ).status,
    502,
  );
});
test("media API preserves rate limits and interrupted streams cannot write", async () => {
  const provider = {
    list: async () => {
      throw new ContentError(429, "Wait", "rate_limit", 90);
    },
    upload: () => {
      throw Error("must not write");
    },
  };
  const response = await mediaApi(request("GET"), {}, provider, decode);
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("Retry-After"), "90");
  const body = new ReadableStream({
    start(controller) {
      controller.error(new Error("connection lost"));
    },
  });
  const interrupted = new Request("https://example.com/api/admin/media", {
    method: "POST",
    headers: {
      Origin: "https://example.com",
      "Content-Type": "application/json",
    },
    body,
    duplex: "half",
  });
  assert.equal((await mediaApi(interrupted, {}, provider, decode)).status, 502);
});
test("all media endpoints require verified Access and administrator identity; no local bypass", async () => {
  for (const path of [
    "/api/admin/media",
    "/api/admin/media/" + filename,
    "/api/admin/media/" + filename + "/preview",
  ])
    for (const method of ["GET", "POST", "PUT", "DELETE"])
      for (const host of ["localhost", "example.com"]) {
        const response = await worker.fetch(
          new Request("http://" + host + path, {
            method,
            headers: { "Cf-Access-Jwt-Assertion": "fake" },
          }),
          { LOCAL_ADMIN: "true" },
        );
        assert.ok([401, 403].includes(response.status));
      }
});
test("Markdown image insertion escapes alt punctuation and schema accepts optional featured alt", async () => {
  const markdown = markdownImage(
    "/uploads/" + filename,
    "Poster [details] <script>",
  );
  assert.equal(
    markdown,
    `![Poster \\[details\\] \\<script\\>](/uploads/${filename})`,
  );
  const { documentSchema } = await import("../src/lib/content.js");
  const value = {
    metadata: {
      title: "Event",
      description: "Details",
      published: "2026-11-12",
      date: "2027-01-01",
      draft: true,
      image: "/uploads/" + filename,
      imageAlt: "Descriptive artwork",
    },
    body: markdown,
  };
  assert.equal(documentSchema("events").safeParse(value).success, true);
});
test("reference scans still decode image URLs when unrelated prose includes bare percent signs", () => {
  const encoded = filename.replaceAll("-", "%2D");
  assert.equal(
    referencesMedia(`A 50% discount\n![poster](/uploads/${encoded})`, filename),
    true,
  );
  assert.equal(
    referencesMedia(
      `![poster](/uploads/${filename.replaceAll("-", "\\-")})`,
      filename,
    ),
    true,
  );
});
test("the content API rejects deleted library selections before committing a post", async () => {
  const { contentApi } = await import("../worker/cms/api.js");
  const fake = fakeGit();
  let saves = 0;
  fake.git.save = async (collection, id, document) => {
    saves++;
    return { id, sha, ...document };
  };
  const body = {
    id: "art-event",
    metadata: {
      title: "Event",
      description: "Details",
      published: "2026-11-12",
      date: "2027-01-01",
      draft: true,
      image: "/uploads/" + filename,
      imageAlt: "Artwork",
    },
    body: "Hello",
  };
  const request = () =>
    new Request("https://example.com/api/admin/content/events", {
      method: "POST",
      headers: {
        Origin: "https://example.com",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
  assert.equal((await contentApi(request(), {}, fake.git)).status, 400);
  assert.equal(saves, 0);
  const item = await fake.provider.upload(
    payload,
    await validateImage(bytes, decode),
  );
  assert.equal((await contentApi(request(), {}, fake.git)).status, 201);
  assert.equal(saves, 1);
  await fake.provider.remove(filename, item.sha);
  assert.equal((await contentApi(request(), {}, fake.git)).status, 400);
  assert.equal(saves, 1);
});
test("oversized encoded media is rejected with 413 before GitHub access", async () => {
  const fake = fakeGit();
  const response = await mediaApi(
    request("POST", "", {
      ...payload,
      content: base64(new Uint8Array(MAX_MEDIA_BYTES + 1)),
    }),
    {},
    fake.provider,
    decode,
  );
  assert.equal(response.status, 413);
  assert.equal(fake.state.calls.length, 0);
});
test("animated WebP and APNG inputs are rejected", async () => {
  const animated = bytes.slice();
  animated[20] |= 2;
  assert.throws(() => sourceInfo(animated));
  await assert.rejects(
    () => validateImage(animated, decode),
    (e) => e.status === 400,
  );
  const png = new Uint8Array(
    await readFile(new URL("fixtures/media.png", import.meta.url)),
  );
  const apng = new Uint8Array(png.length + 20);
  apng.set(png.subarray(0, 33));
  new DataView(apng.buffer).setUint32(33, 8);
  apng.set(new TextEncoder().encode("acTL"), 37);
  apng.set(png.subarray(33), 53);
  assert.throws(() => sourceInfo(apng));
});
test("library quotas reject new uploads without publishing any commit", async () => {
  const fake = fakeGit();
  for (let i = 0; i < 200; i++)
    fake.state.files.set(`public/uploads/photo-${i}.webp`, { sha, size: 1 });
  await assert.rejects(
    async () =>
      fake.provider.upload(payload, await validateImage(bytes, decode)),
    (e) => e.status === 413,
  );
  assert.equal(fake.state.commits.length, 0);
});
