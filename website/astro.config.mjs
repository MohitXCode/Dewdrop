import { URL } from "node:url";
import { copyFile } from "node:fs/promises";
import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";

export default defineConfig({
  site: "https://mohitxcode.github.io",
  base: "/Dewdrop",
  output: "static",
  vite: { worker: { format: "es" } },
  integrations: [
    sitemap(),
    {
      name: "sitemap-alias",
      hooks: {
        // Keep the Search Console index and expose the conventional path too.
        "astro:build:done": async ({ dir }) => {
          await copyFile(new URL("sitemap-index.xml", dir), new URL("sitemap.xml", dir));
        },
      },
    },
  ],
  build: {
    assets: "_astro",
  },
});
