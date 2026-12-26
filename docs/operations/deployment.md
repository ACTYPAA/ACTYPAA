# Deployment and commit verification

For technical maintainers. Verify external build settings before relying on them. Never deploy simply to run automated tests.

## Deployment

The project uses an existing Cloudflare deployment pipeline connected to GitHub. Deployments rebuild the public Astro output when changes are committed to the configured branch. The exact external Cloudflare dashboard build settings are not stored in the supplied CMS diff and should be verified in the Cloudflare project configuration.

Cloudflare routing settings, including `workers_dev` and custom `404-page` handling, should remain in the project's Wrangler configuration so that deployments do not reset dashboard-only changes.

Before enabling production CMS publishing, test creation, editing, draft exclusion, publication, deletion and GitHub conflict handling against an isolated repository or staging branch. Then confirm the resulting public pages and the admin API access policies.

## Commit and deployment tracking

The UI distinguishes unsaved local changes, saved commits, pending builds, build success awaiting live verification, confirmed live revisions, unavailable tracking and explicit failures. It never equates a successful Contents API mutation or a green build check with a live deployment.

`/build-info.json` is a tiny static artifact generated with the rest of the public assets. It contains only the full commit SHA from `WORKERS_CI_COMMIT_SHA` (Workers Builds), `CF_PAGES_COMMIT_SHA` (Pages), or `SITE_COMMIT_SHA` (other trusted build systems), in that priority order. It has no secret data. Local builds without CI variables emit `null`, rather than falsely describing uncommitted work as a clean Git revision. No build or deployment command was changed. The Worker reads this artifact via its current `ASSETS` binding and confirms **Live deployment verified** when its revision equals the saved commit or GitHub confirms that the live revision includes it. This checks the hostname/version serving the admin request, not some other production hostname.

For progress/failure information before the new assets are live, configure `GITHUB_DEPLOYMENT_CHECK` to the exact name of the production Cloudflare deployment check in GitHub and grant the App **Checks: Read**. A separate installation token scoped only to Checks read is requested for this API; publishing retains the existing contents-only token. Check runs are matched to both name and `head_sha`. No Cloudflare API token or extra backend is required. A successful check reports **Build succeeded · live verification pending**; failed/cancelled/timed-out checks report failure while preserving the saved commit. Without this optional configuration, live SHA verification still works and intermediate progress is reported as unverified.

Polling runs every 15 seconds for at most 20 completed status requests, pauses requests while the tab is hidden, stops on verified success/failure or request error, and offers manual refresh. Navigate to Dashboard to see recent commits and check the latest one after returning to admin. When the saved and live SHAs differ, the Worker calls GitHub's compare API with **saved as base, live as head** (`/compare/{savedSha}...{liveSha}?per_page=1`). `identical` and `ahead` verify deployment; `behind` means deployment is pending; `diverged` remains unverified. The UI names the newer live revision and explains that it includes the saved commit. Ancestry establishes inclusion in build history, not that later edits have left every content field unchanged.

Exact SHA matches require no GitHub request. Known comparison statuses are cached for at most 100 immutable full-SHA pairs per warm provider, with concurrent lookups shared; failures and unknown responses are never cached. A changed live SHA gets a fresh lookup. Comparison errors/missing data return an unverified result with a safe explanation and retain optional check-run progress/failures. For `behind` or `diverged`, checks supplement the ancestry state through `checkState` and the message; failed checks also appear as an alert. A green check alone never verifies deployment. Rate-limited comparisons skip extra check requests on that poll. No Cloudflare account settings are inspected.

Workers Builds supplies the build SHA automatically; see [Cloudflare build configuration](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/). Check-run matching uses GitHub's [Checks API](https://docs.github.com/en/rest/checks/runs#list-check-runs-for-a-git-reference).

## Build watch paths

If custom filters exist, include the configured content directories, `public/uploads/` and `src/data/site.json`. Keep Worker-first asset routing and the existing public draft filtering. See the configuration and subsystem references for the related requirements.

## Related documentation

- [GitHub and Cloudflare Access setup](configuration.md)
- [Post-deployment checks](seo.md)
- [Committee publication guide](../administration/publication.md)
- [Automated validation](../development/testing.md)

[Documentation index](../index.md)
