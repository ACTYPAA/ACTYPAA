import { importPKCS8, SignJWT } from "jose";
import { collections, slugSchema } from "../../src/lib/content.js";
import { parseContent, serializeContent } from "./documents.js";
export class ContentError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
/** @typedef {{id:string, sha:string, metadata:Record<string, any>, body:string}} ContentRecord */
/** @typedef {{list(collection:string):Promise<ContentRecord[]>, read(collection:string,id:string):Promise<ContentRecord>, save(collection:string,id:string,document:any,sha?:string):Promise<ContentRecord>, remove(collection:string,id:string,sha:string):Promise<void>}} ContentProvider */
const fail = (status, message) => {
  throw new ContentError(status, message);
};
export class GitHubContentProvider {
  constructor(env, transport = (...args) => fetch(...args)) {
    this.env = env;
    this.transport = transport;
  }
  path(collection, id) {
    if (
      !collections.includes(collection) ||
      (id !== undefined && !slugSchema.safeParse(id).success)
    )
      fail(400, "Invalid collection or identifier.");
    return `src/content/${collection}${id === undefined ? "" : `/${id}.md`}`;
  }
  async request(path, options = {}, token) {
    let response;
    try {
      response = await this.transport(`https://api.github.com${path}`, {
        ...options,
        headers: {
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2026-03-10",
          "User-Agent": "ACTYPAA-CMS",
          Authorization: `Bearer ${token || (await this.token())}`,
          "Content-Type": "application/json",
        },
        signal: AbortSignal.timeout(20000),
      });
    } catch (error) {
      if (error instanceof ContentError) throw error;
      fail(502, "GitHub is unavailable. Try again later.");
    }
    if (!response.ok) {
      if (
        response.status === 429 ||
        (response.status === 403 &&
          (response.headers.get("x-ratelimit-remaining") === "0" ||
            response.headers.has("retry-after")))
      )
        fail(429, "GitHub rate limit reached. Try again later.");
      if (response.status === 404)
        fail(404, "Content or configured repository was not found.");
      if ([409, 422].includes(response.status))
        fail(
          409,
          "Content changed or the slug already exists. Reload before trying again.",
        );
      fail(
        502,
        "GitHub could not complete this operation. Check repository permissions and branch rules.",
      );
    }
    return response.json();
  }
  async token() {
    if (this.accessToken && this.expires > Date.now() + 60000)
      return this.accessToken;
    const e = this.env;
    if (
      ![
        "GITHUB_APP_ID",
        "GITHUB_INSTALLATION_ID",
        "GITHUB_PRIVATE_KEY",
        "GITHUB_OWNER",
        "GITHUB_REPO",
        "GITHUB_BRANCH",
      ].every((k) => e[k])
    )
      fail(503, "Content management is not configured.");
    if (
      !/^[\w.-]+$/.test(e.GITHUB_OWNER) ||
      !/^[\w.-]+$/.test(e.GITHUB_REPO) ||
      !/^\d+$/.test(e.GITHUB_INSTALLATION_ID)
    )
      fail(503, "Content management configuration is invalid.");
    try {
      const key = await importPKCS8(
        e.GITHUB_PRIVATE_KEY.replaceAll("\\n", "\n"),
        "RS256",
      );
      const now = Math.floor(Date.now() / 1000);
      const jwt = await new SignJWT({})
        .setProtectedHeader({ alg: "RS256" })
        .setIssuer(e.GITHUB_APP_ID)
        .setIssuedAt(now - 60)
        .setExpirationTime(now + 540)
        .sign(key);
      const result = await this.request(
        `/app/installations/${e.GITHUB_INSTALLATION_ID}/access_tokens`,
        {
          method: "POST",
          body: JSON.stringify({
            repositories: [e.GITHUB_REPO],
            permissions: { contents: "write" },
          }),
        },
        jwt,
      );
      this.accessToken = result.token;
      this.expires = Date.parse(result.expires_at);
      return this.accessToken;
    } catch (error) {
      if (error instanceof ContentError) throw error;
      fail(503, "GitHub App authentication is not configured correctly.");
    }
  }
  async endpoint(collection, id) {
    const path = this.path(collection, id);
    await this.token();
    return `/repos/${this.env.GITHUB_OWNER}/${this.env.GITHUB_REPO}/contents/${path}`;
  }
  async read(collection, id) {
    const entry = await this.request(
      `${await this.endpoint(collection, id)}?ref=${encodeURIComponent(this.env.GITHUB_BRANCH)}`,
    );
    if (
      entry.type !== "file" ||
      entry.encoding !== "base64" ||
      entry.size > 120000
    )
      fail(502, "This file cannot be edited in the CMS.");
    try {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(
        Uint8Array.from(atob(entry.content.replace(/\s/g, "")), (c) =>
          c.charCodeAt(0),
        ),
      );
      return { id, sha: entry.sha, ...parseContent(collection, text) };
    } catch {
      fail(
        502,
        `The document ${id} has unsupported content or metadata. Correct it in the repository before editing.`,
      );
    }
  }
  async list(collection) {
    const entries = await this.request(
      `${await this.endpoint(collection)}?ref=${encodeURIComponent(this.env.GITHUB_BRANCH)}`,
    );
    if (!Array.isArray(entries) || entries.length >= 1000)
      fail(502, "Content directory is too large or invalid.");
    const rows = [];
    for (const entry of entries) {
      if (entry.type !== "file" || !entry.name.endsWith(".md")) continue;
      const id = entry.name.slice(0, -3);
      if (!slugSchema.safeParse(id).success)
        fail(
          502,
          "A content filename is unsupported. Use lowercase words separated by hyphens.",
        );
      rows.push(await this.read(collection, id));
    }
    return rows;
  }
  async save(collection, id, document, sha) {
    const text = serializeContent(collection, document);
    const content = btoa(
      Array.from(new TextEncoder().encode(text), (b) =>
        String.fromCharCode(b),
      ).join(""),
    );
    const result = await this.request(await this.endpoint(collection, id), {
      method: "PUT",
      body: JSON.stringify({
        message: `cms: ${sha ? "update" : "create"} ${collection}/${id} (${document.metadata.draft ? "draft" : "published"})`,
        content,
        sha,
        branch: this.env.GITHUB_BRANCH,
      }),
    });
    return { id, sha: result.content.sha, ...document };
  }
  async remove(collection, id, sha) {
    await this.request(await this.endpoint(collection, id), {
      method: "DELETE",
      body: JSON.stringify({
        message: `cms: delete ${collection}/${id}`,
        sha,
        branch: this.env.GITHUB_BRANCH,
      }),
    });
  }
}
