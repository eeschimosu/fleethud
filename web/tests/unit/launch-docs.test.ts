import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const root = path.resolve(import.meta.dirname, "../../..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");
const social = JSON.parse(read("docs/SOCIAL_30D.json"));

test("the calendar has 30 drafts on 30 consecutive days", () => {
  const start = Date.parse(`${social.calendar[0].date}T00:00:00Z`);
  assert.equal(social.calendar.length, 30);
  social.calendar.forEach((item: { day: number; date: string; status: string }, i: number) => {
    assert.equal(item.day, i + 1);
    assert.equal(item.date, new Date(start + i * 86_400_000).toISOString().slice(0, 10));
    assert.equal(item.status, "draft");
  });
});

test("every calendar asset exists, and posts for X fit", () => {
  const scripts = new Set(social.videoScripts.map((s: { id: string }) => s.id));
  for (const { day, platform, asset, text } of social.calendar) {
    if (asset?.startsWith("script-")) assert.ok(scripts.has(asset), `day ${day}: ${asset}`);
    if (asset?.startsWith("docs/")) assert.ok(existsSync(path.join(root, asset)), `day ${day}`);
    // X counts every link as 23 characters
    if (platform === "x") {
      assert.ok(text.replace(/https?:\/\/\S+/g, "x".repeat(23)).length <= 280, `day ${day}`);
    }
  }
});

test("local links in the launch documents work", () => {
  for (const file of [
    "README.md",
    "docs/LAUNCH_PACK.md",
    "docs/DIRECTORIES_AND_BACKLINKS.md",
  ]) {
    const text = read(file);
    const links = [
      ...text.matchAll(/\]\((?!https?:|#|mailto:)([^)#\s]+)/g),
      ...text.matchAll(/(?:src|srcset)="(?!https?:)([^"]+)"/g),
    ];
    assert.ok(links.length > 0, file);
    for (const [, link] of links) {
      assert.ok(existsSync(path.join(root, path.dirname(file), link)), `${file}: ${link}`);
    }
  }
});

test("the social card is a 1200x630 WebP, with the same size in PNG", () => {
  const webp = readFileSync(path.join(root, "web/public/og-image.webp"));
  assert.equal(webp.toString("latin1", 8, 15), "WEBPVP8");
  assert.equal(webp.toString("latin1", 12, 16), "VP8 ");
  assert.deepEqual([webp.readUInt16LE(26) & 0x3fff, webp.readUInt16LE(28) & 0x3fff], [1200, 630]);
  const png = readFileSync(path.join(root, "web/public/og-image.png"));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
});
