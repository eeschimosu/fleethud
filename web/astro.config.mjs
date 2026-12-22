import cloudflare from "@astrojs/cloudflare";
import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";

const site = process.env.SITE_URL || "https://fleethud.iglustar.io";

export default defineConfig({
  site,
  output: "server",
  adapter: cloudflare({
    platformProxy: {
      enabled: true,
    },
    imageService: "passthrough",
  }),
  vite: {
    plugins: [tailwindcss()],
    ssr: {
      external: ["node:async_hooks", "node:crypto"],
    },
  },
  integrations: [react()],
});
