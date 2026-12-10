// @ts-check
import { defineConfig } from "astro/config";
import react from "@astrojs/react";

import sitemap from "@astrojs/sitemap";

// https://astro.build/config
export default defineConfig({
  site: "https://actypaa.org.au",
  integrations: [react(), sitemap()],
  output: "static",
  vite: { resolve: { dedupe: ["react", "react-dom", "zod"] } },
});
