import { createExports as createAstroExports } from "@astrojs/cloudflare/entrypoints/server.js";
import { rangeResponse } from "./lib/byte-range";

type AstroFetch = ReturnType<typeof createAstroExports>["default"]["fetch"];

/** Astro hands public files straight to the asset server, so byte ranges for videos are added here. */
export function createExports(manifest: Parameters<typeof createAstroExports>[0]) {
  const astro = createAstroExports(manifest).default;
  const fetch: AstroFetch = async (request, env, context) => {
    if (/^\/samples\/[^/]+\.mp4$/.test(new URL(request.url).pathname)) {
      const asset = await env.ASSETS.fetch(request.url);
      if (asset.status === 200) {
        return rangeResponse(request as unknown as Request, asset);
      }
      return asset;
    }
    return astro.fetch(request, env, context);
  };
  return { default: { fetch } };
}
