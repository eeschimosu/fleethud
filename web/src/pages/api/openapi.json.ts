import type { APIRoute } from "astro";
import { OPENAPI_SPEC } from "../../lib/openapi";

export const prerender = true;

export const GET: APIRoute = () =>
  new Response(JSON.stringify(OPENAPI_SPEC, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
