import { importPKCS8, SignJWT } from "jose";
import { slugSchema } from "../../lib/content.js";
import { parseContent, serializeContent } from "./documents.js";
export class ContentError extends Error {
  constructor(status, message, code, retryAfter) {
    super(message);
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}
/** @typedef {{id:string, sha:string, commitSha?:string|null, metadata:Record<string, any>, body:string}} ContentRecord */
/** @typedef {{state:string, sha:string, liveSha:string|null, message:string, checkState?:string}} Deployment */
/** @typedef {{
 * list(collection:string):Promise<{items:ContentRecord[],warnings:string[]}>,
 * read(collection:string,id:string):Promise<ContentRecord>,
 * save(collection:string,id:string,document:any,sha?:string):Promise<ContentRecord>,
 * remove(collection:string,id:string,sha:string):Promise<{commitSha?:string|null}>,
 * recent():Promise<{sha:string,message:string,date?:string}[]>,
 * deployment(sha:string,liveSha:string|null):Promise<Deployment>
 * }} ContentProvider */
const fail = (status, message) => {
  throw new ContentError(status, message);
};
export class GitHubContentProvider {
  constructor(env, config, transport = (...args) => fetch(...args)) {
    if (!config) throw Error("CMS configuration is required");
    this.config = config;
    this.env = env;
    this.transport = transport;
    this.documents = new Map();
    this.comparisons = new Map();
  }
  path(collection, id) {
    if (
      !Object.hasOwn(this.config.collections, collection) ||
      (id !== undefined && !slugSchema.safeParse(id).success)
    )
      fail(400, "Invalid collection or identifier.");
    return `${this.config.collections[collection].path}${id === undefined ? "" : `/${id}.md`}`;
  }
  async request(path, options = {}, token) {
    const authorization = token || (await this.token());
    const reading = !options.method || options.method === "GET";
    for (let attempt = 0; attempt < (reading ? 2 : 1); attempt++) {
      let response;
      try {
        // Preserve the wrapper: Workers native fetch must not bind to this provider.
        response = await this.transport(`https://api.github.com${path}`, {
          ...options,
          headers: {
            Accept: "application/vnd.github+json",
            "X-GitHub-Api-Version": "2026-03-10",
            "User-Agent": "Git-backed-CMS",
            Authorization: `Bearer ${authorization}`,
            "Content-Type": "application/json",
          },
          signal: AbortSignal.timeout(10000),
        });
      } catch (error) {
        if (reading && attempt === 0) continue;
        console.error("GitHub API network failure", {
          method: options.method || "GET",
          endpoint: path.split("?")[0],
          error: error instanceof Error ? error.name : "UnknownError",
        });
        throw new ContentError(
          502,
          reading
            ? "GitHub is unavailable. Try again later."
            : "The save result could not be confirmed. Check the latest repository version before retrying.",
          reading ? undefined : "uncertain_write",
        );
      }
      if (response.ok) {
        try {
          return await response.json();
        } catch {
          throw new ContentError(
            502,
            "GitHub returned an unreadable response. Check the latest version before retrying.",
            reading ? undefined : "uncertain_write",
          );
        }
      }
      if (
        response.status === 429 ||
        (response.status === 403 &&
          (response.headers.get("x-ratelimit-remaining") === "0" ||
            response.headers.has("retry-after")))
      ) {
        const wait = Number(response.headers.get("retry-after"));
        const reset = Number(response.headers.get("x-ratelimit-reset"));
        const retry =
          wait > 0
            ? wait
            : reset > 0
              ? reset - Math.floor(Date.now() / 1000)
              : 60;
        throw new ContentError(
          429,
          "GitHub rate limit reached. Wait before refreshing or saving again.",
          "rate_limit",
          Math.min(3600, Math.max(1, retry)),
        );
      }
      if (response.status === 404)
        fail(404, "Content or configured repository was not found.");
      if ([409, 422].includes(response.status))
        throw new ContentError(
          409,
          "The repository changed or this web address already exists. Your local edits are preserved.",
          "conflict",
        );
      if (
        reading &&
        attempt === 0 &&
        [502, 503, 504].includes(response.status)
      ) {
        await response.body?.cancel();
        continue;
      }
      // Keep diagnostics server-side; never log auth headers, tokens or request bodies.
      let upstreamMessage = "Unparseable GitHub response";
      try {
        const body = await response.json();
        if (typeof body?.message === "string")
          upstreamMessage = body.message.slice(0, 500);
      } catch {
        // GitHub may return HTML or an empty body during an upstream failure.
      }
      console.error("GitHub API failure", {
        method: options.method || "GET",
        endpoint: path.split("?")[0],
        status: response.status,
        requestId: response.headers.get("x-github-request-id"),
        message: upstreamMessage,
      });
      fail(
        502,
        "GitHub could not complete this operation. Check repository permissions and branch rules.",
      );
    }
  }
  async token() {
    if (this.tokenPromise) return this.tokenPromise;
    this.tokenPromise = this.createToken();
    try {
      return await this.tokenPromise;
    } finally {
      this.tokenPromise = null;
    }
  }
  async createToken(checks = false) {
    if (
      checks &&
      this.checkAccessToken &&
      this.checkExpires > Date.now() + 60000
    )
      return this.checkAccessToken;
    if (!checks && this.accessToken && this.expires > Date.now() + 60000)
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
            permissions: checks ? { checks: "read" } : { contents: "write" },
          }),
        },
        jwt,
      );
      if (!result.token || !Number.isFinite(Date.parse(result.expires_at)))
        fail(502, "GitHub returned an invalid installation token.");
      if (checks) {
        this.checkAccessToken = result.token;
        this.checkExpires = Date.parse(result.expires_at);
        return result.token;
      }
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
      throw new ContentError(
        502,
        "This file cannot be edited in the CMS.",
        "invalid_document",
      );
    try {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(
        Uint8Array.from(atob(entry.content.replace(/\s/g, "")), (c) =>
          c.charCodeAt(0),
        ),
      );
      const item = {
        id,
        sha: entry.sha,
        ...parseContent(collection, text, this.config),
      };
      this.remember(collection, item);
      return item;
    } catch {
      throw new ContentError(
        502,
        `The document ${id} has unsupported content or metadata. Correct it in the repository before editing.`,
        "invalid_document",
      );
    }
  }
  async list(collection) {
    let entries;
    try {
      entries = await this.request(
        `${await this.endpoint(collection)}?ref=${encodeURIComponent(this.env.GITHUB_BRANCH)}`,
      );
    } catch (error) {
      if (!(error instanceof ContentError) || error.status !== 404) throw error;
      const root = `/repos/${this.env.GITHUB_OWNER}/${this.env.GITHUB_REPO}`;
      const tree = await this.request(
        `${root}/git/trees/${encodeURIComponent(this.env.GITHUB_BRANCH)}?recursive=1`,
      );
      if (
        tree.truncated !== false ||
        !Array.isArray(tree.tree) ||
        tree.tree.some(
          (entry) =>
            typeof entry.path !== "string" ||
            !["tree", "blob", "commit"].includes(entry.type),
        )
      )
        throw new ContentError(
          503,
          "The content directory could not be verified. Try again later.",
        );
      const directory = this.path(collection);
      if (
        tree.tree.some(
          (entry) =>
            entry.path === directory ||
            entry.path.startsWith(directory + "/") ||
            (directory.startsWith(entry.path + "/") && entry.type !== "tree"),
        )
      )
        throw error;
      return { items: [], warnings: [] };
    }
    if (!Array.isArray(entries) || entries.length >= 1000)
      fail(502, "Content directory is too large or invalid.");
    const rows = [];
    const warnings = [];
    const files = entries.filter(
      (entry) => entry.type === "file" && entry.name.endsWith(".md"),
    );
    for (let offset = 0; offset < files.length; offset += 4) {
      const batch = await Promise.allSettled(
        files.slice(offset, offset + 4).map(async (entry) => {
          const id = entry.name.slice(0, -3);
          if (!slugSchema.safeParse(id).success)
            throw new ContentError(
              502,
              `Unsupported filename: ${entry.name}`,
              "invalid_document",
            );
          const cached = this.documents.get(`${collection}/${id}`);
          return cached && entry.sha && cached.sha === entry.sha
            ? cached
            : this.read(collection, id);
        }),
      );
      for (const result of batch) {
        if (result.status === "fulfilled") rows.push(result.value);
        else if (
          result.reason instanceof ContentError &&
          (result.reason.code === "invalid_document" ||
            result.reason.status === 404)
        )
          warnings.push(result.reason.message);
        else throw result.reason;
      }
    }
    return { items: rows, warnings };
  }
  remember(collection, item) {
    this.documents.set(`${collection}/${item.id}`, item);
    if (this.documents.size > 100)
      this.documents.delete(this.documents.keys().next().value);
  }
  async save(collection, id, document, sha) {
    const text = serializeContent(collection, document, this.config);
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
    const item = {
      id,
      sha: result.content.sha,
      commitSha: result.commit?.sha || null,
      ...document,
    };
    this.remember(collection, item);
    return item;
  }
  async remove(collection, id, sha) {
    const result = await this.request(await this.endpoint(collection, id), {
      method: "DELETE",
      body: JSON.stringify({
        message: `cms: delete ${collection}/${id}`,
        sha,
        branch: this.env.GITHUB_BRANCH,
      }),
    });
    this.documents.delete(`${collection}/${id}`);
    return { commitSha: result.commit?.sha || null };
  }
  async recent() {
    await this.token();
    const pages = await Promise.all(
      [
        ...new Set(
          Object.values(this.config.collections).map((item) => item.path),
        ),
        this.config.settings.path,
      ].map((path) =>
        this.request(
          `/repos/${this.env.GITHUB_OWNER}/${this.env.GITHUB_REPO}/commits?sha=${encodeURIComponent(this.env.GITHUB_BRANCH)}&path=${encodeURIComponent(path)}&per_page=6`,
        ),
      ),
    );
    const commits = [
      ...new Map(pages.flat().map((entry) => [entry.sha, entry])).values(),
    ];
    return commits
      .sort((a, b) =>
        (b.commit.committer?.date || "").localeCompare(
          a.commit.committer?.date || "",
        ),
      )
      .slice(0, 6)
      .map((entry) => ({
        sha: entry.sha,
        message: entry.commit.message.split("\n")[0].slice(0, 300),
        date: entry.commit.committer?.date,
      }));
  }
  async compareDeployment(sha, liveSha) {
    const key = `${sha}:${liveSha}`;
    if (this.comparisons.has(key)) return this.comparisons.get(key);
    // Immutable full-SHA pairs have immutable ancestry. Share concurrent lookups and
    // bound the warm-isolate cache; failures/unknown data must be retried later.
    const pending = (async () => {
      await this.token();
      const data = await this.request(
        `/repos/${this.env.GITHUB_OWNER}/${this.env.GITHUB_REPO}/compare/${sha}...${liveSha}?per_page=1`,
      );
      if (!["identical", "ahead", "behind", "diverged"].includes(data?.status))
        throw new ContentError(502, "Commit comparison is unavailable.");
      return data.status;
    })();
    this.comparisons.set(key, pending);
    if (this.comparisons.size > 100)
      this.comparisons.delete(this.comparisons.keys().next().value);
    try {
      return await pending;
    } catch (error) {
      if (this.comparisons.get(key) === pending) this.comparisons.delete(key);
      throw error;
    }
  }
  async deployment(sha, liveSha) {
    if (!/^[a-f0-9]{40}$/.test(sha)) fail(400, "Invalid commit SHA.");
    liveSha =
      typeof liveSha === "string" && /^[a-f0-9]{40}$/.test(liveSha)
        ? liveSha
        : null;
    if (sha === liveSha) return classifyDeployment(sha, liveSha, [], "");
    const base = { sha, liveSha };
    let comparison;
    let comparisonRateLimited = false;
    if (liveSha) {
      try {
        comparison = await this.compareDeployment(sha, liveSha);
      } catch (error) {
        comparisonRateLimited =
          error instanceof ContentError && error.status === 429;
      }
      if (comparison === "ahead" || comparison === "identical")
        return {
          ...base,
          state: "deployed",
          message:
            comparison === "ahead"
              ? "The live website build includes this saved commit and newer commits."
              : "This commit is live on this website.",
        };
    }
    const fallback = {
      ...base,
      state: comparison === "behind" ? "pending" : "unverified",
      message:
        comparison === "behind"
          ? "The live website build is older than this saved commit. Waiting for deployment."
          : comparison === "diverged"
            ? "The saved commit and live website build have diverged. Inclusion in the live build is not verified."
            : liveSha
              ? "GitHub commit comparison is unavailable. Live deployment could not be verified."
              : "Commit saved. No live build revision is available for deployment verification.",
    };
    if (!this.env.GITHUB_DEPLOYMENT_CHECK || comparisonRateLimited)
      return fallback;
    try {
      await this.token();
      // Preserve the independent Checks token: tracking permissions cannot affect publishing.
      const checkToken = await this.createToken(true);
      const data = await this.request(
        `/repos/${this.env.GITHUB_OWNER}/${this.env.GITHUB_REPO}/commits/${sha}/check-runs?check_name=${encodeURIComponent(this.env.GITHUB_DEPLOYMENT_CHECK)}&filter=latest&per_page=100`,
        {},
        checkToken,
      );
      if (!Array.isArray(data?.check_runs))
        throw new ContentError(502, "Build checks are unavailable.");
      const check = classifyDeployment(
        sha,
        liveSha,
        data.check_runs,
        this.env.GITHUB_DEPLOYMENT_CHECK,
      );
      // Ancestry remains authoritative. Checks add progress/failure details but
      // cannot make an older or divergent live build contain the saved commit.
      if (comparison === "behind" || comparison === "diverged")
        return {
          ...fallback,
          checkState: check.state,
          message: `${fallback.message} ${check.message}`,
        };
      return { ...check, message: `${fallback.message} ${check.message}` };
    } catch {
      return {
        ...fallback,
        message: `${fallback.message} Build-check status is also unavailable. Your saved commit is unaffected.`,
      };
    }
  }
}
export function classifyDeployment(sha, liveSha, runs, name) {
  const base = { sha, liveSha: liveSha || null };
  if (sha === liveSha)
    return {
      ...base,
      state: "deployed",
      message: "This commit is live on this website.",
    };
  const check = runs
    .filter((run) => run.name === name && run.head_sha === sha)
    .sort((a, b) => b.id - a.id)[0];
  if (!check)
    return {
      ...base,
      state: "pending",
      message: "Commit saved. Waiting for the configured deployment check.",
    };
  if (check.status !== "completed")
    return {
      ...base,
      state: "pending",
      message: "Deployment is queued or building for this commit.",
    };
  if (check.conclusion === "success")
    return {
      ...base,
      state: "built",
      message:
        "Build check succeeded. Waiting to verify this commit on the live website.",
    };
  if (
    [
      "failure",
      "cancelled",
      "timed_out",
      "action_required",
      "startup_failure",
    ].includes(check.conclusion)
  )
    return {
      ...base,
      state: "failed",
      message:
        "Deployment check failed or was cancelled. The saved commit is still in GitHub.",
    };
  return {
    ...base,
    state: "unverified",
    message:
      "The build check did not confirm a deployment. Check the build pipeline.",
  };
}
const providers = new WeakMap();
export function contentProvider(env, config) {
  if (!config) throw Error("CMS configuration is required");
  if (!providers.has(env)) providers.set(env, new WeakMap());
  const scoped = providers.get(env);
  if (!scoped.has(config))
    scoped.set(config, new GitHubContentProvider(env, config));
  return scoped.get(config);
}
