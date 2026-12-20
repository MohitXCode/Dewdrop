import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";

export default defineConfig({
  site: "https://mohitxcode.github.io",
  base: "/Dewdrop",
  output: "static",
  integrations: [sitemap()],
  build: {
    assets: "_astro",
  },
});
