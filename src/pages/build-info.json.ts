// Static revision bundled with the deployed assets, never inferred from local HEAD.
export const prerender = true;
export function GET() {
  const revision =
    import.meta.env.WORKERS_CI_COMMIT_SHA ||
    import.meta.env.CF_PAGES_COMMIT_SHA ||
    import.meta.env.SITE_COMMIT_SHA;
  return Response.json({
    commit: revision && /^[a-f0-9]{40}$/.test(revision) ? revision : null,
  });
}
