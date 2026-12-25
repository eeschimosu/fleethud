/**
 * Renders the studio hero (light and dark) and the 1200x630 social card.
 *
 * The desks in assets/brand/studio/ are generated photographs with an empty display. The interface
 * on that display is a screenshot of the running site, so the text is sharp and always the product.
 *
 *   pnpm build && pnpm preview        # in another terminal
 *   node scripts/render-studio.mjs    # needs ffmpeg and a Playwright Chromium
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const BASE_URL = process.env.STUDIO_BASE_URL || "http://127.0.0.1:8787";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const brand = path.join(root, "assets/brand");
const site = path.join(root, "web/public");
const tmp = mkdtempSync(path.join(tmpdir(), "fleethud-studio-"));

/** Pixel positions inside the 2752x1536 plates: the empty display, and the part we keep. */
const PLATE = { width: 2752, height: 1536 };
const HERO = {
  display: { x: 756, y: 350, w: 1240, h: 813 },
  crop: { x: 420, y: 176, w: 2240 },
  out: { w: 1920, h: 1080 },
};
const CARD = {
  display: { x: 1281, y: 351, w: 1194, h: 812 },
  crop: { x: 150, y: 124, w: 2602 },
  out: { w: 1200, h: 630 },
};

const dataUrl = (file, type) => `data:${type};base64,${readFileSync(file).toString("base64")}`;
const webp = (from, to, quality) =>
  execFileSync(
    "ffmpeg",
    ["-v", "error", "-y", "-i", from, "-c:v", "libwebp", "-quality", String(quality), to],
  );

/** The demo's Mac desktop without the iPhone, at the proportions of the display it goes on. */
async function captureDesk(browser, theme, display, deskWidth, popoverWidth) {
  const height = Math.round((deskWidth * display.h) / display.w);
  const page = await browser.newPage({
    viewport: { width: deskWidth, height },
    deviceScaleFactor: 3,
    reducedMotion: "reduce", // first reading, no drift: every run gives the same picture
  });
  await page.addInitScript((t) => localStorage.setItem("fleethud-theme", t), theme);
  await page.goto(BASE_URL, { waitUntil: "networkidle" });
  await page.addStyleTag({
    content: `
      #workbench .desk { position: fixed !important; inset: 0; z-index: 999; border: 0 !important; border-radius: 0 !important; }
      #workbench .desk .phone { display: none !important; }
      #workbench .desk > .grid { display: block !important; padding: 10px 18px 0 !important; }
      #workbench .desk .face { width: ${popoverWidth}px; margin: 0 0 0 auto !important; }`,
  });
  const fits = await page.evaluate(
    () => document.querySelector("#workbench .face").getBoundingClientRect().bottom < innerHeight,
  );
  if (!fits) throw new Error("The popover is taller than the display. Raise deskWidth.");
  await page.evaluate(() => document.fonts.ready);
  const file = path.join(tmp, `desk-${theme}-${deskWidth}.png`);
  await page.screenshot({ path: file });
  await page.close();
  return file;
}

/** Puts the desk screenshot on the plate and photographs the result. */
async function compose(browser, { plate, desk, scene, name, copy = "" }) {
  const { display, crop, out } = scene;
  const k = out.w / crop.w;
  const page = await browser.newPage({ viewport: { width: out.w, height: out.h } });
  await page.setContent(
    `<style>
      * { margin: 0; box-sizing: border-box; }
      body { width: ${out.w}px; height: ${out.h}px; overflow: hidden; position: relative; }
      .plate, .screen { position: absolute; }
      .plate { left: ${-crop.x * k}px; top: ${-crop.y * k}px; width: ${PLATE.width * k}px; }
      .screen {
        left: ${(display.x - crop.x) * k}px; top: ${(display.y - crop.y) * k}px;
        width: ${display.w * k}px; height: ${display.h * k}px;
      }
    </style>
    <img class="plate" src="${dataUrl(path.join(brand, "studio", plate), "image/webp")}">
    <img class="screen" src="${dataUrl(desk, "image/png")}">
    ${copy}`,
    { waitUntil: "networkidle" },
  );
  await page.evaluate(() => document.fonts.ready);
  const file = path.join(tmp, `${name}.png`);
  await page.screenshot({ path: file });
  await page.close();
  return file;
}

const CARD_COPY = `
  <style>
    @font-face { font-family: Bricolage; font-weight: 200 800; src: url(${dataUrl(path.join(site, "fonts/bricolage-var.woff2"), "font/woff2")}); }
    @font-face { font-family: 'Instrument Serif'; font-style: italic; src: url(${dataUrl(path.join(site, "fonts/instrument-serif-italic.woff2"), "font/woff2")}); }
    em { font: italic 400 1.12em/0.8 'Instrument Serif'; letter-spacing: -0.02em; }
    .copy { position: absolute; left: 60px; top: 0; bottom: 0; width: 430px; display: flex;
      flex-direction: column; justify-content: center; padding-bottom: 92px; font-family: Bricolage; color: #3d2e25; }
    .brand { display: flex; align-items: center; gap: 13px; font-size: 32px; font-weight: 800; letter-spacing: -0.04em; }
    .brand img { width: 46px; height: 46px; border-radius: 11px; }
    h1 { margin-top: 30px; font-size: 66px; line-height: 0.98; font-weight: 800; letter-spacing: -0.045em; }
    p { margin-top: 26px; font-size: 23px; line-height: 1.38; font-weight: 500; color: #5e4c40; }
  </style>
  <div class="copy">
    <div class="brand"><img src="${dataUrl(path.join(brand, "favicon.svg"), "image/svg+xml")}">FleetHUD</div>
    <h1>Know before your agents <em>stall</em></h1>
    <p>Machines and AI quotas in your<br>Mac menu bar. Open source.</p>
  </div>`;

const browser = await chromium.launch();
try {
  const hero = async (theme) => {
    const desk = await captureDesk(browser, theme, HERO.display, 940, 590);
    const name = `hero-${theme}`;
    const png = await compose(browser, { plate: `plate-${theme}.webp`, desk, scene: HERO, name });
    webp(png, path.join(site, "studio", `${name}.webp`), 86);
  };
  const card = async () => {
    const desk = await captureDesk(browser, "light", CARD.display, 800, 560);
    const png = await compose(browser, {
      plate: "plate-og.webp",
      desk,
      scene: CARD,
      name: "og-image",
      copy: CARD_COPY,
    });
    webp(png, path.join(brand, "og-image.webp"), 90);
    copyFileSync(png, path.join(brand, "og-image.png"));
    for (const ext of ["webp", "png"]) {
      copyFileSync(path.join(brand, `og-image.${ext}`), path.join(site, `og-image.${ext}`));
    }
  };
  await Promise.all([hero("light"), hero("dark"), card()]);
} finally {
  await browser.close();
  rmSync(tmp, { recursive: true, force: true });
}
console.log("Wrote web/public/studio/hero-{light,dark}.webp and og-image.{webp,png}");
