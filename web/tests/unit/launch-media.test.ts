import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { parseByteRange, rangeResponse } from "../../src/lib/byte-range.ts";

const root = path.resolve(import.meta.dirname, "../../..");

/** Width and height of a lossy WebP. */
function webpSize(file: string) {
  const data = readFileSync(path.join(root, file));
  assert.equal(data.toString("latin1", 8, 16), "WEBPVP8 ", file);
  return [data.readUInt16LE(26) & 0x3fff, data.readUInt16LE(28) & 0x3fff];
}

test("the demo video is small, starts at once, and has picture and sound", () => {
  const data = readFileSync(path.join(root, "web/public/samples/demo.mp4"));
  assert.ok(data.length <= 5 * 1024 * 1024, `${data.length} bytes`);

  const boxes: string[] = [];
  let moov = Buffer.alloc(0);
  for (let at = 0; at < data.length; at += data.readUInt32BE(at)) {
    const type = data.toString("latin1", at + 4, at + 8);
    boxes.push(type);
    if (type === "moov") moov = data.subarray(at, at + data.readUInt32BE(at));
  }
  assert.ok(boxes.indexOf("moov") < boxes.indexOf("mdat"), `faststart: ${boxes}`);
  assert.ok(moov.includes("avc1"), "H.264 picture");
  assert.ok(moov.includes("mp4a"), "AAC sound");

  const header = moov.indexOf("mvhd") + 4;
  const seconds = moov.readUInt32BE(header + 16) / moov.readUInt32BE(header + 12);
  assert.ok(Math.abs(seconds - 15) < 0.1, `${seconds} seconds`);
  assert.deepEqual(webpSize("web/public/samples/demo.webp"), [1280, 720]);
});

test("the launch gallery has five 1270x760 slides", () => {
  const slides = readdirSync(path.join(root, "docs/launch-gallery"));
  assert.equal(slides.length, 5);
  for (const slide of slides) {
    assert.deepEqual(webpSize(`docs/launch-gallery/${slide}`), [1270, 760], slide);
  }
});

test("byte ranges follow RFC 9110", () => {
  assert.deepEqual(parseByteRange("bytes=0-1", 100), { start: 0, end: 1 });
  assert.deepEqual(parseByteRange("bytes=40-", 100), { start: 40, end: 99 });
  assert.deepEqual(parseByteRange("bytes=90-500", 100), { start: 90, end: 99 });
  assert.deepEqual(parseByteRange("bytes=-10", 100), { start: 90, end: 99 });
  assert.deepEqual(parseByteRange("bytes=-500", 100), { start: 0, end: 99 });
  assert.equal(parseByteRange("bytes=100-", 100), "unsatisfiable");
  assert.equal(parseByteRange("bytes=-0", 100), "unsatisfiable");
  for (const whole of [null, "", "bytes=-", "bytes=5-2", "bytes=0-1,4-5", "items=0-1"]) {
    assert.equal(parseByteRange(whole, 100), null, String(whole));
  }
});

test("a video asset is answered in byte ranges and keeps its own headers", async () => {
  const asset = () =>
    new Response("0123456789", {
      headers: { "Content-Type": "video/mp4", ETag: '"v1"', "X-Frame-Options": "DENY" },
    });
  const ask = (headers: Record<string, string>) =>
    rangeResponse(new Request("https://fleethud.test/samples/demo.mp4", { headers }), asset());

  const part = await ask({ Range: "bytes=2-4" });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get("content-range"), "bytes 2-4/10");
  assert.equal(part.headers.get("accept-ranges"), "bytes");
  assert.equal(part.headers.get("x-frame-options"), "DENY");
  assert.equal(await part.text(), "234");

  const whole = await ask({});
  assert.equal(whole.status, 200);
  assert.equal(await whole.text(), "0123456789");
  assert.equal((await ask({ Range: "bytes=2-4", "If-Range": '"old"' })).status, 200);
  assert.equal((await ask({ Range: "bytes=2-4", "If-Range": '"v1"' })).status, 206);
  const past = await ask({ Range: "bytes=10-" });
  assert.equal(past.status, 416);
  assert.equal(past.headers.get("content-range"), "bytes */10");
});
