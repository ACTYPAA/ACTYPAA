import { programmeSchema, programmeIssues } from "../../src/lib/programme.js";
import { ContentError } from "../cms/github.js";
import { unbase64 } from "../media/provider.js";
export async function readProgramme(github, ref) {
  const root = `/repos/${github.env.GITHUB_OWNER}/${github.env.GITHUB_REPO}`;
  const file = await github.request(
    `${root}/contents/src/data/programme.json?ref=${encodeURIComponent(ref)}`,
  );
  try {
    if (
      file.type !== "file" ||
      file.encoding !== "base64" ||
      file.size > 500000
    )
      throw Error();
    const bytes = unbase64(file.content);
    if (bytes.length > 500000) throw Error();
    return {
      ...programmeSchema.parse(
        JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)),
      ),
      sha: file.sha,
    };
  } catch {
    throw new ContentError(
      502,
      "The programme could not be validated. Ask a site maintainer to check its data before publishing convention dates.",
    );
  }
}
export function validateProgramme(programme, convention, acknowledged) {
  const issues = programmeIssues(programme, convention);
  if (!issues.length) return;
  const affected = issues
    .map((item) => `${item.title} (${item.dateLabel}): ${item.reason}`)
    .join("; ");
  if (!programme.demonstration) {
    const error = new ContentError(
      400,
      `Convention dates or times conflict with scheduled sessions: ${affected}. Keep the existing dates and times or ask a site maintainer to update the programme first.`,
    );
    error.fields = issues.flatMap((item) =>
      item.fields.map((path) => ({
        path,
        message: `${item.title}: ${item.reason}`,
      })),
    );
    throw error;
  }
  if (!acknowledged)
    throw new ContentError(
      400,
      `Demonstration sessions differ from these dates or times: ${affected}. Review and acknowledge that these sessions are illustrative before publishing.`,
    );
}
