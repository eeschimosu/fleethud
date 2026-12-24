import type { APIRoute } from "astro";
import { parseByteRange } from "../../../lib/byte-range";

export const prerender = false;

/** The demo video with byte ranges. The static asset server always sends the whole file. */
export const GET: APIRoute = async ({ request, locals }) => {
  const asset = await locals.runtime.env.ASSETS.fetch(new URL("/samples/demo.mp4", request.url));
  if (!asset.ok) return new Response(null, { status: 404 });

  const file = await asset.arrayBuffer();
  const etag = asset.headers.get("etag");
  const headers = new Headers({
    "Content-Type": "video/mp4",
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
  });
  if (etag) headers.set("ETag", etag);

  // After an update, a browser holding half of the old file must start over
  const ifRange = request.headers.get("if-range");
  const range =
    ifRange && ifRange !== etag
      ? null
      : parseByteRange(request.headers.get("range"), file.byteLength);

  if (range === "unsatisfiable") {
    headers.set("Content-Range", `bytes */${file.byteLength}`);
    return new Response(null, { status: 416, headers });
  }
  if (!range) return new Response(file, { headers });
  headers.set("Content-Range", `bytes ${range.start}-${range.end}/${file.byteLength}`);
  return new Response(file.slice(range.start, range.end + 1), { status: 206, headers });
};
