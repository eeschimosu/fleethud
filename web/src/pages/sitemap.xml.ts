import type { APIRoute } from "astro";
import { siteUrl } from "../lib/site";

export const prerender = true;

export const GET: APIRoute = () => {
  const urls = [
    { loc: siteUrl("/"), priority: "1.0" },
    { loc: siteUrl("/privacy"), priority: "0.6" },
    { loc: siteUrl("/terms"), priority: "0.5" },
    { loc: siteUrl("/llms.txt"), priority: "0.8" },
    { loc: siteUrl("/openapi.json"), priority: "0.7" },
    { loc: siteUrl("/.well-known/mcp.json"), priority: "0.7" },
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${u.loc}</loc>
    <lastmod>2026-12-24</lastmod>
    <changefreq>weekly</changefreq>
    <priority>${u.priority}</priority>
  </url>`,
  )
  .join("\n")}
</urlset>
`;
  return new Response(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
};
