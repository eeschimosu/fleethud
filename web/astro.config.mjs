import cloudflare from "@astrojs/cloudflare";
import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";
import cspHashes from "./scripts/csp-hashes.mjs";

const site = process.env.SITE_URL || "https://fleethud.iglustar.io";

export default defineConfig({
  site,
  output: "server",
  adapter: cloudflare({
    platformProxy: {
      enabled: true,
    },
    imageService: "passthrough",
    workerEntryPoint: { path: "src/worker.ts" },
  }),
  vite: {
    plugins: [tailwindcss()],
    ssr: {
      external: ["node:async_hooks", "node:crypto"],
    },
  },
  integrations: [react(), cspHashes()],
});
