import { createContentModel } from "../lib/content.js";
import { uploadedNames } from "../worker/media/references.js";
import { GitHubMediaProvider } from "../worker/media/provider.js";
import { ContentError } from "../worker/cms/github.js";
export async function saveContent(
  provider,
  origin,
  collection,
  id,
  document,
  sha,
  config = provider.config,
) {
  const value = createContentModel(config)
    .documentSchema(collection)
    .parse(document);
  const localImages = uploadedNames(value, origin, config.media.url);
  if (localImages.length) {
    const { items } = await new GitHubMediaProvider(provider, config).list();
    if (localImages.some((name) => !items.some((item) => item.name === name)))
      throw new ContentError(
        400,
        "A selected library image no longer exists. Choose or upload a replacement before saving.",
      );
  }
  return provider.save(collection, id, value, sha);
}
