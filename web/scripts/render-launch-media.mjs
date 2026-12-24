/**
 * Renders the 15-second demo video, its poster, and the five launch gallery slides.
 *
 * Every interface in them is a capture of the running site. Only the desk and the shelf behind it
 * (assets/brand/studio/) are generated pictures. compose-demo.py adds the camera moves and the sound.
 *
 *   pnpm build && pnpm preview              # in another terminal
 *   node scripts/render-launch-media.mjs    # needs ffmpeg, a Playwright Chromium, Python 3 with Pillow
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const BASE_URL = process.env.STUDIO_BASE_URL || "http://127.0.0.1:8787";
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const brand = path.join(root, "assets/brand");
const samples = path.join(root, "web/public/samples");
const gallery = path.join(root, "docs/launch-gallery");
const tmp = mkdtempSync(path.join(tmpdir(), "fleethud-launch-"));

const VIDEO = { w: 1920, h: 1080 };
const SLIDE = { w: 1270, h: 760 };
/** The empty display inside plate-og.webp (2752x1536). */
const DISPLAY = { x: 1281, y: 351, w: 1194, h: 812 };

const dataUrl = (file, type) => `data:${type};base64,${readFileSync(file).toString("base64")}`;
const png = (name) => dataUrl(path.join(tmp, `${name}.png`), "image/png");
const plate = (name) => dataUrl(path.join(brand, "studio", `${name}.webp`), "image/webp");
const ICON = dataUrl(path.join(brand, "favicon.svg"), "image/svg+xml");

const browser = await chromium.launch();

/** Opens the site with a clock we hold, so each capture shows an exact second of the demo. */
async function openSite({ width, height, theme = "light", scale = 2.5 }) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
  await page.clock.install({ time: new Date("2026-12-22T09:41:00Z") });
  await page.addInitScript((t) => localStorage.setItem("fleethud-theme", t), theme);
  await page.goto(BASE_URL, { waitUntil: "networkidle" });
  await page.clock.pauseAt(new Date("2026-12-22T10:00:00Z"));
  await page.evaluate(() => document.fonts.ready);
  return page;
}

/**
 * The demo's Mac desktop, full frame, with the popover or the phone on the right.
 * `menus: false` clears the left of the menu bar, which the camera in the video would cut through.
 * `steps` are [name, scenario, machine, second]; one file is written for each.
 */
async function captureDesk({ width, height, theme, show = "popover", menus = true, steps }) {
  const page = await openSite({ width, height, theme });
  await page.addStyleTag({
    content: `
      #workbench .desk { position: fixed !important; inset: 0; z-index: 999; border: 0 !important; border-radius: 0 !important; }
      #workbench .desk > .grid { display: block !important; padding: 10px 18px 0 !important; }
      #workbench .face { width: 590px; margin: 0 0 0 auto !important; ${show === "phone" ? "display: none;" : ""} }
      #workbench .phone { width: 352px; height: 100vh; margin: 14px 96px 0 auto !important; ${show === "phone" ? "" : "display: none;"} }
      ${menus ? "" : "#workbench .menubar > :first-child { visibility: hidden; }"}
      #workbench .dot-beat::after { animation: none !important; opacity: 0; }`,
  });
  let current = "";
  for (const [name, scenario, machine, second] of steps) {
    if (scenario !== current) {
      // Leaving and coming back starts the scenario at its first second, even the default one
      for (const tab of ["Quota burn", "All green", "Host offline", scenario]) {
        await page.getByRole("tab", { name: tab, exact: true }).dispatchEvent("click");
      }
      current = scenario;
      page.second = 0;
    }
    if (machine) {
      await page.locator("#workbench").getByRole("tab", { name: machine }).dispatchEvent("click");
    }
    for (; page.second < second; page.second++) await page.clock.runFor(1000);
    await page.waitForTimeout(350); // meter colours ease in
    const last = show === "phone" ? ".phone .space-y-5" : ".face";
    const bottom = await page
      .locator(`#workbench ${last}`)
      .evaluate((el) => el.getBoundingClientRect().bottom);
    if (bottom > height) throw new Error(`${name}: the interface ends at ${bottom} of ${height}`);
    await page.screenshot({ path: path.join(tmp, `${name}.png`) });
  }
  await page.close();
}

/** One part of the page by itself, on a transparent ground. */
async function captureElement(name, selector, { width, prepare }) {
  const page = await openSite({ width, height: 1200, scale: 2 });
  await page.addStyleTag({
    content: `#site-header, a[href="#main"] { display: none !important; }
      html, body, .band { background: transparent !important; }
      [data-reveal] { opacity: 1 !important; transform: none !important; }`,
  });
  const target = page.locator(selector).first();
  await target.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500); // client:visible parts wake up
  await prepare?.(page);
  await page.waitForTimeout(400);
  await target.screenshot({ path: path.join(tmp, `${name}.png`), omitBackground: true });
  await page.close();
}

const BASE_CSS = `
  * { margin: 0; box-sizing: border-box; }
  body { position: relative; overflow: hidden; font-family: "Plus Jakarta Sans"; font-weight: 600; color: #1b1916; }
  .full { position: absolute; inset: 0; width: 100%; height: 100%; }
  .abs { position: absolute; }
  h1 { font-weight: 800; letter-spacing: -0.045em; line-height: 1; text-wrap: balance; }
  .brand { display: flex; align-items: center; font-weight: 800; letter-spacing: -0.04em; }`;

/** Draws a small HTML page of our own: slides, captions and the end card. */
async function draw(name, size, html, { transparent = false } = {}) {
  const page = await browser.newPage({ viewport: { width: size.w, height: size.h } });
  await page.setContent(
    `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@600;800&display=block">
    <style>${BASE_CSS} body { width: ${size.w}px; height: ${size.h}px; }</style>${html}`,
    { waitUntil: "networkidle" },
  );
  await page.evaluate(() => document.fonts.ready);
  const file = path.join(tmp, `${name}.png`);
  await page.screenshot({ path: file, omitBackground: transparent });
  await page.close();
  return file;
}

// ---------- Video: captions and end card ----------

const caption = (name, text, { note = "Demo fleet, simulated data", color = "#1b1916" } = {}) =>
  draw(
    name,
    VIDEO,
    `<div class="abs" style="left:92px; top:60px; bottom:0; width:730px; display:flex; align-items:center; color:${color}">
      <h1 style="font-size:88px">${text}</h1></div>
    <p class="abs" style="left:94px; bottom:52px; font-size:26px; color:#45403a">${note}</p>`,
    { transparent: true },
  );

const videoArt = () =>
  Promise.all([
    draw(
      "title",
      VIDEO,
      `<div class="abs" style="left:92px; top:0; bottom:130px; width:660px; display:flex; flex-direction:column; justify-content:center">
        <div class="brand" style="gap:20px; font-size:50px"><img src="${ICON}" style="width:72px; border-radius:17px">FleetHUD</div>
        <h1 style="margin-top:44px; font-size:104px">Know before your agents stall</h1></div>`,
      { transparent: true },
    ),
    caption("cap-live", "Every machine, live in your menu bar"),
    caption("cap-offline", "One goes quiet. You see it."),
    caption("cap-units", "Failed services, by name"),
    caption("cap-quota", "An account runs low. See when it resets."),
    draw(
      "end",
      VIDEO,
      `<div class="full" style="background:#f4f1ea; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center">
        <img src="${ICON}" style="width:148px; border-radius:34px">
        <h1 style="margin-top:44px; font-size:132px">FleetHUD</h1>
        <p style="margin-top:30px; font-size:40px; color:#45403a">Open source, for Mac and iPhone</p>
        <p style="margin-top:54px; font-size:44px; font-weight:800; color:#9c3d22">fleethud.iglustar.io</p></div>`,
    ),
  ]);

// ---------- Gallery slides ----------

const slideCopy = (title, text, { width = 440, ink = "#1b1916", body = "#45403a" } = {}) => `
  <div class="abs" style="left:58px; top:0; bottom:0; width:${width}px; display:flex; flex-direction:column; justify-content:center; color:${ink}">
    <h1 style="font-size:58px">${title}</h1>
    <p style="margin-top:22px; font-size:22px; line-height:1.42; color:${body}">${text}</p></div>`;
const slideNote = (text, color = "#45403a") =>
  `<p class="abs" style="left:58px; bottom:30px; font-size:16px; color:${color}">${text}</p>`;

async function slides() {
  const k = SLIDE.w / 2552; // the part of the desk plate we keep
  const [px, py] = [150, 4];
  const files = await Promise.all([
    draw(
      "01-know-before-your-agents-stall",
      SLIDE,
      `<img class="abs" src="${plate("plate-og")}" style="left:${-px * k}px; top:${-py * k}px; width:${2752 * k}px">
      <img class="abs" src="${png("slide-laptop")}" style="left:${(DISPLAY.x - px) * k}px; top:${(DISPLAY.y - py) * k}px; width:${DISPLAY.w * k}px; height:${DISPLAY.h * k}px">
      <div class="abs" style="left:58px; top:0; bottom:110px; width:440px; display:flex; flex-direction:column; justify-content:center">
        <div class="brand" style="gap:13px; font-size:32px"><img src="${ICON}" style="width:46px; border-radius:11px">FleetHUD</div>
        <h1 style="margin-top:28px; font-size:66px">Know before your agents stall</h1>
        <p style="margin-top:24px; font-size:22px; line-height:1.42; color:#45403a">Machines and AI quotas in your<br>Mac menu bar. Open source.</p></div>
      ${slideNote("Demo fleet, in a generated studio scene")}`,
    ),
    draw(
      "02-a-machine-goes-quiet",
      SLIDE,
      `<img class="full" src="${png("slide-offline")}">
      ${slideCopy("A machine goes quiet. You see it.", "No stale green ticks. When a machine stops answering, its units are marked unverified.")}
      ${slideNote("Demo fleet, simulated data")}`,
    ),
    draw(
      "03-see-the-reset-coming",
      SLIDE,
      `<img class="full" src="${png("slide-quota")}">
      ${slideCopy("One account is nearly empty. Another is not.", "Your AI limits side by side, with the time each one resets.", { width: 560, ink: "#f5f1e9", body: "#cfc8bc" })}
      ${slideNote("Demo fleet, simulated data", "#cfc8bc")}`,
    ),
    draw(
      "04-it-can-look-never-touch",
      SLIDE,
      `<img class="abs" src="${plate("plate-shelf")}" style="right:-14px; top:0; height:${SLIDE.h}px">
      <div class="abs" style="left:58px; top:54px; width:900px">
        <h1 style="font-size:58px">It can look, never touch</h1>
        <p style="margin-top:18px; font-size:22px; line-height:1.42; color:#45403a">One small Go collector on each machine.<br>Four GET endpoints, no root, no commands.</p></div>
      <img class="abs" src="${png("slide-schema")}" style="left:58px; top:250px; width:490px; border-radius:22px; box-shadow:0 22px 50px rgba(27,25,22,.2)">
      ${slideNote("Example answer. The shelf is a generated picture")}`,
    ),
    draw(
      "05-break-a-pretend-fleet",
      SLIDE,
      `<div class="full" style="background:#f4f1ea"></div>
      <div class="abs" style="left:58px; right:58px; top:44px; display:flex; align-items:center; justify-content:space-between; gap:40px">
        <h1 style="font-size:54px; white-space:nowrap">Break a pretend fleet first</h1>
        <p style="width:420px; font-size:19px; line-height:1.42; color:#45403a">The playground runs in your browser. Then it writes the setup commands for your real machines.</p></div>
      <img class="abs" src="${png("slide-playground")}" style="left:58px; top:154px; width:1154px">
      <div class="abs" style="left:0; right:0; bottom:0; height:130px; background:linear-gradient(transparent, #f4f1ea 55%)"></div>
      ${slideNote("A simulation. No account needed").replace("bottom:30px", "bottom:22px")}`,
    ),
  ]);
  for (const file of files) {
    toWebp(file, path.join(gallery, `${path.basename(file, ".png")}.webp`), 90);
  }
}

function toWebp(from, to, quality) {
  execFileSync(
    "ffmpeg",
    ["-v", "error", "-y", "-i", from, "-c:v", "libwebp", "-quality", String(quality), to],
  );
}

try {
  mkdirSync(samples, { recursive: true });
  mkdirSync(gallery, { recursive: true });
  const laptopHeight = (width) => Math.round((width * DISPLAY.h) / DISPLAY.w);
  await Promise.all([
    captureDesk({
      width: 1152,
      height: laptopHeight(1152),
      menus: false,
      steps: [["laptop", "All green", "macbook-m4", 0]],
    }),
    captureDesk({
      width: 1152,
      height: 648,
      menus: false,
      steps: [
        ["live-0", "All green", "macbook-m4", 0],
        ["live-2", "All green", "macbook-m4", 2],
        ["live-4", "All green", "worker-01", 4],
        ["offline-0", "Host offline", "ci-node", 0],
        ["offline-2", "Host offline", "worker-01", 2],
      ],
    }),
    captureDesk({
      width: 1080,
      height: 608,
      show: "phone",
      menus: false,
      steps: [0, 1, 2, 3].map((s) => [`quota-${s}`, "Quota burn", null, s]),
    }),
    captureDesk({
      width: 800,
      height: laptopHeight(800),
      steps: [["slide-laptop", "All green", "macbook-m4", 0]],
    }),
    captureDesk({
      width: 1152,
      height: 689,
      steps: [["slide-offline", "Host offline", "ci-node", 0]],
    }),
    captureDesk({
      width: 1040, // below 1024 the phone loses its frame
      height: 622,
      theme: "dark",
      show: "phone",
      steps: [["slide-quota", "Quota burn", null, 0]],
    }),
    captureElement("slide-schema", "#agent .face:has(#schema-panel)", { width: 560 }),
    captureElement("slide-playground", '[data-testid="fleet-stage"]', {
      width: 1240,
      prepare: async (page) => {
        const play = page.locator("#playground");
        await play
          .locator('[data-machine="server-01"]')
          .getByRole("button", { name: "Unplug" })
          .click();
        await page.clock.runFor(3000);
      },
    }),
    videoArt(),
  ]);
  await slides();

  execFileSync("python3", [path.join(here, "compose-demo.py"), tmp, brand, samples], {
    stdio: "inherit",
  });
} finally {
  await browser.close();
  if (process.env.KEEP_TMP) console.log(tmp);
  else rmSync(tmp, { recursive: true, force: true });
}
console.log("Wrote web/public/samples/demo.{mp4,webp} and docs/launch-gallery/*.webp");
