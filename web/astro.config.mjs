import cloudflare from "@astrojs/cloudflare";
import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";

const site = process.env.SITE_URL || "https://fleethud.ichim.me";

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
