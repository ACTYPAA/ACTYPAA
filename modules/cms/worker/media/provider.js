import { z } from "zod";
import { ContentError } from "../cms/github.js";
import {
  mediaName,
  mediaFilename,
  mediaUrl,
  altSchema,
  MAX_MEDIA_BYTES,
} from "../../lib/media.js";
import { referencesMedia } from "./references.js";
import { parseContent } from "../cms/documents.js";
const shaSchema = z.string().regex(/^[a-f0-9]{40}$/);
const metadata = z
  .object({
    alt: altSchema,
    width: z.number().int().positive().max(2000),
    height: z.number().int().positive().max(2000),
    bytes: z.number().int().positive().max(MAX_MEDIA_BYTES),
    mime: z.literal("image/webp"),
    uploadedAt: z.iso.datetime(),
  })
  .strict();
const manifestSchema = z
  .object({ version: z.literal(1), items: z.record(mediaName, metadata) })
  .strict();

const decodeText = (bytes) =>
  new TextDecoder("utf-8", { fatal: true }).decode(bytes);
export function base64(bytes) {
  let result = "";
  for (let i = 0; i < bytes.length; i += 8192)
    result += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(result);
}
export function unbase64(value) {
  return Uint8Array.from(atob(value.replace(/\s/g, "")), (c) =>
    c.charCodeAt(0),
  );
}
export class GitHubMediaProvider {
  constructor(github, config = github.config) {
    if (!config) throw Error("CMS configuration is required");
    this.config = config;
    this.github = github;
  }
  async root() {
    await this.github.token();
    return `/repos/${this.github.env.GITHUB_OWNER}/${this.github.env.GITHUB_REPO}`;
  }
  async head() {
    const root = await this.root();
    const ref = await this.github.request(
      `${root}/git/ref/heads/${this.branch()}`,
    );
    return shaSchema.parse(ref.object.sha);
  }
  branch() {
    return this.github.env.GITHUB_BRANCH.split("/")
      .map(encodeURIComponent)
      .join("/");
  }
  async directory(head) {
    try {
      const entries = await this.github.request(
        `${await this.root()}/contents/${this.config.media.path}?ref=${head}`,
      );
      if (!Array.isArray(entries) || entries.length >= 1000)
        throw new ContentError(502, "Media directory is too large or invalid.");
      return entries;
    } catch (error) {
      if (error instanceof ContentError && error.status === 404) return [];
      throw error;
    }
  }
  async blob(sha, limit = MAX_MEDIA_BYTES) {
    shaSchema.parse(sha);
    const entry = await this.github.request(
      `${await this.root()}/git/blobs/${sha}`,
    );
    if (entry.encoding !== "base64" || entry.size > limit)
      throw new ContentError(
        502,
        "Repository file is too large or unsupported.",
      );
    const bytes = unbase64(entry.content);
    if (bytes.length > limit)
      throw new ContentError(502, "Repository file is too large.");
    return bytes;
  }
  async manifest(entries) {
    const file = entries.find((entry) => entry.name === "_media.json");
    if (!file) return { version: 1, items: {} };
    if (file.type !== "file")
      throw new ContentError(502, "Media metadata must be a regular file.");
    try {
      return manifestSchema.parse(
        JSON.parse(decodeText(await this.blob(file.sha, 300000))),
      );
    } catch (error) {
      if (error instanceof ContentError) throw error;
      throw new ContentError(
        502,
        "Media metadata is invalid. Ask a site maintainer to correct it before making changes.",
      );
    }
  }
  async snapshot() {
    const head = await this.head();
    const entries = await this.directory(head);
    const manifest = await this.manifest(entries);
    return { head, entries, manifest };
  }
  item(entry, manifest, revision) {
    const details = manifest.items[entry.name];
    return {
      revision,
      name: entry.name,
      sha: entry.sha,
      url: mediaUrl(entry.name, this.config.media.url),
      size: entry.size,
      mime: "image/webp",
      ...details,
    };
  }
  async list() {
    const snapshot = await this.snapshot();
    const files = snapshot.entries.filter(
      (entry) =>
        entry.type === "file" && mediaName.safeParse(entry.name).success,
    );
    return {
      items: files.map((entry) =>
        this.item(entry, snapshot.manifest, snapshot.head),
      ),
      warnings: snapshot.entries
        .filter(
          (entry) => entry.name !== "_media.json" && !files.includes(entry),
        )
        .map((entry) => `Unsupported media entry: ${entry.name}`),
    };
  }
  async read(name) {
    mediaName.parse(name);
    const snapshot = await this.snapshot();
    const file = snapshot.entries.find(
      (entry) => entry.name === name && entry.type === "file",
    );
    if (!file) throw new ContentError(404, "Image not found.");
    return {
      item: this.item(file, snapshot.manifest, snapshot.head),
      bytes: await this.blob(file.sha),
    };
  }
  async commit(snapshot, nodes, message) {
    // Every path is constructed here; no caller can supply arbitrary repository paths.
    for (const node of nodes) {
      if (
        node.path !== `${this.config.media.path}/_media.json` &&
        (!node.path.startsWith(this.config.media.path + "/") ||
          !mediaName.safeParse(
            node.path.slice(this.config.media.path.length + 1),
          ).success)
      )
        throw new ContentError(400, "Invalid media path.");
    }
    const root = await this.root();
    const parent = await this.github.request(
      `${root}/git/commits/${snapshot.head}`,
    );
    const tree = await this.github.request(`${root}/git/trees`, {
      method: "POST",
      body: JSON.stringify({
        base_tree: parent.tree.sha,
        tree: [
          ...nodes,
          {
            path: `${this.config.media.path}/_media.json`,
            mode: "100644",
            type: "blob",
            content: JSON.stringify(snapshot.manifest, null, 2) + "\n",
          },
        ],
      }),
    });
    const commit = await this.github.request(`${root}/git/commits`, {
      method: "POST",
      body: JSON.stringify({
        message,
        tree: tree.sha,
        parents: [snapshot.head],
      }),
    });
    const commitSha = shaSchema.parse(commit.sha);
    // A stale branch cannot be overwritten; reference checks and deletion share this exact parent.
    await this.github.request(`${root}/git/refs/heads/${this.branch()}`, {
      method: "PATCH",
      body: JSON.stringify({ sha: commitSha, force: false }),
    });
    return commitSha;
  }
  async upload({ name, uploadId, alt }, image) {
    const filename = mediaFilename(name, uploadId);
    const snapshot = await this.snapshot();
    if (snapshot.entries.some((entry) => entry.name === filename))
      throw new ContentError(
        409,
        "This upload already exists. Refresh the library before retrying.",
        "duplicate_upload",
      );
    const files = snapshot.entries.filter(
      (entry) =>
        entry.type === "file" && mediaName.safeParse(entry.name).success,
    );
    if (
      files.length >= 200 ||
      files.reduce((sum, file) => sum + file.size, 0) + image.bytes.length >
        50 * 1024 * 1024
    )
      throw new ContentError(
        413,
        "The library limit (200 images or 50 MiB) has been reached. Ask a maintainer to review storage.",
      );
    const info = {
      alt: altSchema.parse(alt),
      width: image.width,
      height: image.height,
      bytes: image.bytes.length,
      mime: "image/webp",
      uploadedAt: new Date().toISOString(),
    };
    snapshot.manifest.items[filename] = info;
    const blob = await this.github.request(`${await this.root()}/git/blobs`, {
      method: "POST",
      body: JSON.stringify({
        content: base64(image.bytes),
        encoding: "base64",
      }),
    });
    const fileSha = shaSchema.parse(blob.sha);
    const commitSha = await this.commit(
      snapshot,
      [
        {
          path: `${this.config.media.path}/${filename}`,
          mode: "100644",
          type: "blob",
          sha: fileSha,
        },
      ],
      `cms: upload media/${filename}`,
    );
    return {
      name: filename,
      url: mediaUrl(filename, this.config.media.url),
      sha: fileSha,
      size: image.bytes.length,
      ...info,
      commitSha,
      revision: commitSha,
    };
  }
  async update(name, sha, alt, revision) {
    mediaName.parse(name);
    const snapshot = await this.snapshot();
    const file = snapshot.entries.find(
      (entry) => entry.name === name && entry.type === "file",
    );
    if (!file) throw new ContentError(404, "Image not found.");
    if (file.sha !== sha)
      throw new ContentError(
        409,
        "This image changed. Refresh before editing.",
      );
    if (!snapshot.manifest.items[name])
      throw new ContentError(
        400,
        "This image has no managed metadata. Re-upload it to edit the default description.",
      );
    if (snapshot.head !== revision)
      throw new ContentError(
        409,
        "The repository changed since this image was loaded. Refresh images before saving the default description.",
      );
    snapshot.manifest.items[name].alt = altSchema.parse(alt);
    const commitSha = await this.commit(
      snapshot,
      [],
      `cms: describe media/${name}`,
    );
    return { ...this.item(file, snapshot.manifest, commitSha), commitSha };
  }
  async references(name, head) {
    mediaName.parse(name);
    head ||= await this.head();
    const tree = await this.github.request(
      `${await this.root()}/git/trees/${head}?recursive=1`,
    );
    if (tree.truncated || !Array.isArray(tree.tree))
      throw new ContentError(
        503,
        "Reference scan could not be completed. Deletion is blocked.",
      );
    const files = tree.tree.filter((entry) =>
      Object.values(this.config.collections).some(
        (item) =>
          entry.path.startsWith(item.path + "/") && /\.md$/i.test(entry.path),
      ),
    );
    if (
      files.length > 150 ||
      files.some(
        (file) =>
          file.type !== "blob" || file.mode === "120000" || file.size > 120000,
      )
    )
      throw new ContentError(
        503,
        "Content is too large or unsupported for a safe reference scan. Deletion is blocked.",
      );
    const references = [];
    for (let offset = 0; offset < files.length; offset += 4) {
      const found = await Promise.all(
        files.slice(offset, offset + 4).map(async (file) => {
          const text = decodeText(await this.blob(file.sha, 120000));
          if (!referencesMedia(text, name)) return null;
          const collection = Object.keys(this.config.collections).find((id) =>
            file.path.startsWith(this.config.collections[id].path + "/"),
          );
          const path = `${collection}/${file.path.slice(this.config.collections[collection].path.length + 1)}`;
          let metadata;
          try {
            metadata = parseContent(collection, text, this.config).metadata;
          } catch {}
          return {
            path,
            collection,
            title:
              metadata?.title ||
              path.replace(/\.md$/i, "").split("/").pop().replaceAll("-", " "),
            draft: metadata?.draft,
          };
        }),
      );
      references.push(...found.filter(Boolean));
    }
    return references;
  }
  async remove(name, sha) {
    mediaName.parse(name);
    const snapshot = await this.snapshot();
    const file = snapshot.entries.find(
      (entry) => entry.name === name && entry.type === "file",
    );
    if (!file) throw new ContentError(404, "Image not found.");
    if (file.sha !== sha)
      throw new ContentError(
        409,
        "This image changed. Refresh before deleting.",
      );
    const references = await this.references(name, snapshot.head);
    if (references.length) {
      const error = new ContentError(
        409,
        "This image is used by content and cannot be deleted.",
        "media_in_use",
      );
      error.references = references;
      throw error;
    }
    delete snapshot.manifest.items[name];
    const commitSha = await this.commit(
      snapshot,
      [
        {
          path: `${this.config.media.path}/${name}`,
          mode: "100644",
          type: "blob",
          sha: null,
        },
      ],
      `cms: delete media/${name}`,
    );
    return { commitSha };
  }
}
