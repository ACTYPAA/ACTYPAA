export { ContentError } from "./worker/cms/github.js";
import { defineCmsConfig } from "./config.js";
import { contentProvider } from "./worker/cms/github.js";
import { contentApi } from "./worker/cms/api.js";
import { mediaApi } from "./worker/media/api.js";
import { GitHubMediaProvider } from "./worker/media/provider.js";
import { settingsApi } from "./worker/settings/api.js";
import { GitHubSettingsProvider } from "./worker/settings/provider.js";
import { pluginApi } from "./worker/cms/plugin.js";
export function createCmsPlatform({
  config,
  authorise,
  isAllowedEmail,
  settingsDependency,
  settingsWriteOptions,
  revision,
}) {
  config = defineCmsConfig(config);
  if (typeof authorise !== "function" || typeof isAllowedEmail !== "function")
    throw Error("Host authentication and identity policy are required");
  const services = (env) => {
    const content = contentProvider(env, config);
    return {
      content,
      media: new GitHubMediaProvider(content, config),
      settings: new GitHubSettingsProvider(content, config, settingsDependency),
    };
  };
  const matches = (request) => {
    const path = new URL(request.url).pathname.replace(/\/+$/, "");
    return (
      new URL(request.url).pathname === "/mcp" ||
      ["content", "media", "settings"].some(
        (name) =>
          path === `/api/admin/${name}` ||
          path.startsWith(`/api/admin/${name}/`),
      )
    );
  };
  async function handle(request, env) {
    if (!matches(request)) return null;
    if (new URL(request.url).pathname === "/mcp")
      return pluginApi(
        request,
        env,
        authorise,
        isAllowedEmail,
        config,
        services(env),
      );
    if (!(await authorise(request, env, true)))
      return Response.json(
        { error: "An authorised committee identity is required." },
        {
          status: 403,
          headers: {
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
          },
        },
      );
    const service = services(env),
      path = new URL(request.url).pathname;
    if (path.startsWith("/api/admin/settings"))
      return settingsApi(
        request,
        env,
        service.settings,
        config,
        settingsDependency,
        settingsWriteOptions,
      );
    if (path.startsWith("/api/admin/media"))
      return mediaApi(request, env, service.media, config);
    return contentApi(request, env, service.content, config, revision);
  }
  return Object.freeze({ handle, matches, services, config });
}
