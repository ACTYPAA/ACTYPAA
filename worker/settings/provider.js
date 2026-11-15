import { readProgramme, validateProgramme } from "./programme.js";
import { conventionDatesChanged } from "../../src/lib/programme.js";
import { settingsSchema } from "../../src/lib/settings.js";
import { ContentError } from "../cms/github.js";
import { base64, unbase64 } from "../media/provider.js";
export const SETTINGS_PATH = "src/data/site.json";
export class GitHubSettingsProvider {
  constructor(github) {
    this.github = github;
  }
  async endpoint() {
    await this.github.token();
    return `/repos/${this.github.env.GITHUB_OWNER}/${this.github.env.GITHUB_REPO}/contents/${SETTINGS_PATH}`;
  }
  async read(ref = this.github.env.GITHUB_BRANCH) {
    const file = await this.github.request(
      `${await this.endpoint()}?ref=${encodeURIComponent(ref)}`,
    );
    if (file.type !== "file" || file.encoding !== "base64" || file.size > 24000)
      throw new ContentError(
        502,
        "Site Settings must be a JSON document smaller than 24 KB.",
      );
    try {
      const bytes = unbase64(file.content);
      if (bytes.length > 24000) throw Error("Oversized");
      const settings = settingsSchema.parse(
        JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)),
      );
      return { settings, sha: file.sha };
    } catch {
      throw new ContentError(
        502,
        "The repository settings are malformed. Ask a site maintainer to repair src/data/site.json. The current public website is unaffected.",
      );
    }
  }
  async programme() {
    return readProgramme(this.github, this.github.env.GITHUB_BRANCH);
  }
  async save(settings, sha, options = {}) {
    const value = settingsSchema.parse(settings),
      bytes = new TextEncoder().encode(JSON.stringify(value, null, 2) + "\n");
    if (bytes.length > 24000)
      throw new ContentError(
        413,
        "Site Settings are too large. Shorten the public text.",
      );
    // Validate a snapshot and publish with a non-forced ref update. This prevents
    // a concurrent programme edit from racing the convention-date validation.
    if (
      options.baselineConvention &&
      conventionDatesChanged(options.baselineConvention, value.convention)
    ) {
      await this.github.token();
      const root = `/repos/${this.github.env.GITHUB_OWNER}/${this.github.env.GITHUB_REPO}`;
      const branch = encodeURIComponent(this.github.env.GITHUB_BRANCH);
      const head = await this.github.request(`${root}/git/ref/heads/${branch}`);
      const parent = head.object.sha;
      const current = await this.read(parent);
      if (current.sha !== sha)
        throw new ContentError(
          409,
          "Website settings changed. Review your edits against the latest settings.",
        );
      const programme = await readProgramme(this.github, parent);
      if (options.programmeSha !== programme.sha)
        throw new ContentError(
          409,
          "The programme changed. Load the latest settings and review the convention dates again.",
        );
      validateProgramme(
        programme,
        value.convention,
        options.acknowledgeDemonstration,
      );
      const base = await this.github.request(`${root}/git/commits/${parent}`);
      const blob = await this.github.request(`${root}/git/blobs`, {
        method: "POST",
        body: JSON.stringify({ content: base64(bytes), encoding: "base64" }),
      });
      const tree = await this.github.request(`${root}/git/trees`, {
        method: "POST",
        body: JSON.stringify({
          base_tree: base.tree.sha,
          tree: [
            {
              path: SETTINGS_PATH,
              mode: "100644",
              type: "blob",
              sha: blob.sha,
            },
          ],
        }),
      });
      const commit = await this.github.request(`${root}/git/commits`, {
        method: "POST",
        body: JSON.stringify({
          message: "cms: publish site settings",
          tree: tree.sha,
          parents: [parent],
        }),
      });
      await this.github.request(`${root}/git/refs/heads/${branch}`, {
        method: "PATCH",
        body: JSON.stringify({ sha: commit.sha, force: false }),
      });
      return {
        settings: value,
        sha: blob.sha,
        commitSha: commit.sha,
      };
    }
    const result = await this.github.request(await this.endpoint(), {
      method: "PUT",
      body: JSON.stringify({
        message: "cms: publish site settings",
        branch: this.github.env.GITHUB_BRANCH,
        sha,
        content: base64(bytes),
      }),
    });
    return {
      settings: value,
      sha: result.content.sha,
      commitSha: result.commit?.sha || null,
    };
  }
}
