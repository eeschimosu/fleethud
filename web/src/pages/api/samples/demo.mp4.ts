import type { APIRoute } from "astro";
import { rangeResponse } from "../../../lib/byte-range";

export const prerender = false;

/** The demo video at the address the page plays. src/worker.ts answers /samples/demo.mp4 the same way. */
export const GET: APIRoute = async ({ request, locals }) => {
  const asset = await locals.runtime.env.ASSETS.fetch(new URL("/samples/demo.mp4", request.url));
  if (!asset.ok) return new Response(null, { status: 404 });
  return rangeResponse(request, asset);
};
