import type { APIRoute } from "astro";
import { siteUrl } from "../lib/site";

export const prerender = true;

export const GET: APIRoute = () =>
  new Response(
    `User-agent: *
Allow: /
Disallow: /console
Disallow: /api/auth/
Disallow: /api/fleet/

Sitemap: ${siteUrl("/sitemap.xml")}
`,
    {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
      },
    },
  );
