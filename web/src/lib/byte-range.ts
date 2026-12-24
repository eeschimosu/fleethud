/** Reads a Range header with one range. Safari asks for "bytes=0-1" before it plays any video. */
export type ByteRange = { start: number; end: number };

/** null: send the whole file. "unsatisfiable": answer 416. `end` is inclusive, as in the header. */
export function parseByteRange(
  header: string | null,
  size: number,
): ByteRange | "unsatisfiable" | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header?.trim() ?? "");
  if (!match || (!match[1] && !match[2])) return null;
  const [first, last] = [match[1], match[2]];
  if (!first) {
    const length = Math.min(Number(last), size);
    return length > 0 ? { start: size - length, end: size - 1 } : "unsatisfiable";
  }
  const start = Number(first);
  if (last && Number(last) < start) return null;
  if (start >= size) return "unsatisfiable";
  return { start, end: last ? Math.min(Number(last), size - 1) : size - 1 };
}

/** Answers a request for a video from its static asset, which on its own always arrives whole. */
export async function rangeResponse(request: Request, asset: Response): Promise<Response> {
  const file = await asset.arrayBuffer();
  const etag = asset.headers.get("etag");
  const headers = new Headers(asset.headers);
  headers.delete("Content-Length");
  headers.set("Accept-Ranges", "bytes");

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
}
