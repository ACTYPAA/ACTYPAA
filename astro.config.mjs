// @ts-check
import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";
import { canonicalUrl, siteOrigin } from "./src/data/site-identity.mjs";
import { indexableSitemapPages } from "./src/lib/sitemap-pages.mjs";

/** @type {Set<string>} */
let indexablePages;

/** @type {import("astro").AstroIntegration} */
const sitemapOutput = {
  name: "actypaa-sitemap-output",
  hooks: {
    // Run before the sitemap integration. Its serialize callback logs errors
    // without failing the build, so validate the generated assets here.
    "astro:build:done": async (build) => {
      indexablePages = await indexableSitemapPages(build);
    },
  },
};

export default defineConfig({
  site: siteOrigin,
  trailingSlash: "always",
  integrations: [
    react(),
    sitemapOutput,
    sitemap({
      // Astro can report both slash variants in file-format builds.
      filter: (url) => indexablePages.delete(canonicalUrl(url).href),
      serialize: (item) => ({ ...item, url: canonicalUrl(item.url).href }),
    }),
  ],
  output: "static",
  vite: { resolve: { dedupe: ["react", "react-dom", "zod"] } },
});
