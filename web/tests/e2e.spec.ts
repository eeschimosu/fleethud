import { expect, test, type Page } from "@playwright/test";

const THEMES = ["light", "dark"] as const;
const GROUND = { light: "rgb(250, 249, 245)", dark: "rgb(33, 24, 19)" } as const;

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));
  return errors;
}

const groundOf = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);

/** Lowest WCAG contrast of any visible text against the nearest opaque background behind it. */
const lowContrastText = (page: Page) =>
  page.evaluate(() => {
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    const rgba = (css: string) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 1, 1);
      return Array.from(ctx.getImageData(0, 0, 1, 1).data);
    };
    const lum = (c: number[]) => {
      const [r, g, b] = c.slice(0, 3).map((v) => {
        const x = v / 255;
        return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const failures: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode.textContent?.trim();
      const el = walker.currentNode.parentElement;
      if (!text || !el || !el.checkVisibility({ visibilityProperty: true })) continue;
      if (["SCRIPT", "STYLE"].includes(el.tagName)) continue;
      let bg: number[] | null = null;
      for (let n: Element | null = el; n && !bg; n = n.parentElement) {
        const style = getComputedStyle(n);
        // Text over a gradient or glass is reviewed by eye in the screenshots
        if (style.backgroundImage.includes("158deg")) break;
        const c = rgba(style.backgroundColor);
        if (c[3] === 255) bg = c;
      }
      if (!bg) continue;
      const [a, b] = [lum(rgba(getComputedStyle(el).color)), lum(bg)];
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      if (ratio < 4.5) failures.push(`${ratio.toFixed(2)} ${text.slice(0, 40)}`);
    }
    return failures;
  });

test.describe("FleetHUD Landing Page & Interactive Cockpit", () => {
  test("desktop 1440px renders cleanly, switches live scenarios, and captures visual proof", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/", { waitUntil: "networkidle" });

    await expect(
      page.getByRole("heading", { level: 1, name: /Know before your agents stall/i }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Open Cloud Console" }).first()).toBeVisible();

    // Interact with live cockpit: switch to Host offline & inspect ci-node
    await page.locator("#workbench").scrollIntoViewIfNeeded();
    await page.getByRole("tab", { name: "Host offline" }).click();
    await expect(page.getByText("Units unverified (offline)")).toBeVisible();

    // Trigger T3 deep link preview
    await page.getByRole("button", { name: "Open T3" }).first().click();
    await expect(page.getByText(/In the app this opens: t3code:\/\//)).toBeVisible();

    // Toggle pause/resume telemetry stream
    await page.getByRole("button", { name: "Pause telemetry" }).click();
    await expect(page.getByRole("button", { name: "Resume telemetry" })).toBeVisible();

    // Verify SEO canonical + SoftwareApplication & FAQPage JSON-LD
    const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
    expect(canonical).toBe("https://fleethud.iglustar.io/");
    const ldJsonText = await page.locator('script[type="application/ld+json"]').textContent();
    expect(ldJsonText).toContain("SoftwareApplication");
    expect(ldJsonText).toContain("FAQPage");

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("live demo: readings, chart and countdown move together, and pause means still", async ({
    page,
  }) => {
    await page.goto("/", { waitUntil: "networkidle" });
    const demo = page.locator("#workbench");
    const state = async () => ({
      countdown: await demo.locator("[data-countdown]").textContent(),
      chart: await demo.locator("[data-sparkline] polyline").getAttribute("points"),
      vitals: await demo.locator("#workbench-host-panel").textContent(),
    });

    const before = await state();
    await expect.poll(async () => (await state()).countdown).not.toBe(before.countdown);
    await expect.poll(async () => (await state()).chart).not.toBe(before.chart);

    await page.getByRole("button", { name: "Pause telemetry" }).click();
    await expect(demo.getByText("Paused · 4/4 hosts online")).toBeVisible();
    const paused = await state();
    await page.waitForTimeout(2500);
    expect(await state()).toEqual(paused);

    // A new scenario starts from its own first second
    await page.getByRole("tab", { name: "Quota burn" }).click();
    await expect(demo.locator("[data-countdown]")).toHaveText("1:23:18");
    await expect(demo.getByText(/Window resets in 1h 23m/)).toBeVisible();
  });

  test("studio shot follows the theme and loads only the visible picture", async ({ page }) => {
    const loaded: string[] = [];
    page.on("response", (res) => {
      if (res.url().includes("/studio/") && res.ok()) loaded.push(new URL(res.url()).pathname);
    });
    await page.goto("/", { waitUntil: "networkidle" });
    const shot = (theme: string) => page.locator(`.studio-${theme}`);
    const width = (theme: string) =>
      shot(theme).evaluate((img: HTMLImageElement) => img.naturalWidth);

    await shot("light").scrollIntoViewIfNeeded();
    await expect.poll(() => width("light")).toBe(1920);
    await expect(shot("dark")).toBeHidden();
    expect(loaded).toEqual(["/studio/hero-light.webp"]);

    await page.getByRole("button", { name: "Dark theme" }).click();
    await expect(shot("light")).toBeHidden();
    await shot("dark").scrollIntoViewIfNeeded();
    await expect.poll(() => width("dark")).toBe(1920);

    for (const [file, type] of [
      ["/og-image.webp", "image/webp"],
      ["/og-image.png", "image/png"],
    ]) {
      const res = await page.request.get(file);
      expect(res.status()).toBe(200);
      expect(res.headers()["content-type"]).toContain(type);
    }
  });

  test("demo video waits for a click, shows its poster, and answers byte ranges", async ({ page }) => {
    const requested: string[] = [];
    page.on("request", (req) => requested.push(new URL(req.url()).pathname));
    await page.goto("/", { waitUntil: "networkidle" });

    const video = page.locator("#demo video");
    await video.scrollIntoViewIfNeeded();
    await expect(video).toBeVisible();
    await expect(video).toHaveJSProperty("controls", true);
    await expect(video).toHaveJSProperty("autoplay", false);
    const box = (await video.boundingBox())!;
    expect(box.width / box.height).toBeCloseTo(16 / 9, 1);
    expect(requested).toContain("/samples/demo.webp");
    expect(requested.filter((p) => p.endsWith(".mp4"))).toEqual([]);

    const src = (await video.locator("source").first().getAttribute("src"))!;
    const whole = await page.request.get("/samples/demo.mp4");
    expect(whole.status()).toBe(200);
    const file = await whole.body();

    // The address the page plays, and the direct one used for downloads and search engines
    for (const url of [src, "/samples/demo.mp4"]) {
      // What Safari sends first
      const probe = await page.request.get(url, { headers: { Range: "bytes=0-1" } });
      expect(probe.status()).toBe(206);
      expect(probe.headers()["content-type"]).toBe("video/mp4");
      expect(probe.headers()["content-range"]).toBe(`bytes 0-1/${file.length}`);
      expect((await probe.body()).length).toBe(2);

      const tail = await page.request.get(url, { headers: { Range: "bytes=-1000" } });
      expect(tail.status()).toBe(206);
      expect((await tail.body()).equals(file.subarray(-1000))).toBe(true);
      const all = await page.request.get(url);
      expect(all.status()).toBe(200);
      expect((await all.body()).equals(file)).toBe(true);
      const past = await page.request.get(url, { headers: { Range: `bytes=${file.length}-` } });
      expect(past.status()).toBe(416);
    }
  });

  test("WebMCP registers inspect_demo_cluster and simulate_host_alert when navigator.modelContext exists", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const tools = new Map<string, { execute: (args?: Record<string, unknown>) => unknown }>();
      (window as unknown as Record<string, unknown>).__webMcpTools = tools;
      Object.defineProperty(navigator, "modelContext", {
        configurable: true,
        value: {
          registerTool: (tool: { name: string; execute: (args?: Record<string, unknown>) => unknown }) => {
            tools.set(tool.name, tool);
            return () => tools.delete(tool.name);
          },
          unregisterTool: (name: string) => tools.delete(name),
        },
      });
    });

    await page.goto("/", { waitUntil: "networkidle" });
    const toolNames = await page.evaluate(() =>
      Array.from(((window as unknown as Record<string, unknown>).__webMcpTools as Map<string, unknown>).keys()),
    );
    expect(toolNames).toContain("inspect_demo_cluster");
    expect(toolNames).toContain("simulate_host_alert");

    const simResult = await page.evaluate(async () => {
      const tools = (window as unknown as Record<string, unknown>).__webMcpTools as Map<
        string,
        { execute: (args?: Record<string, unknown>) => Promise<unknown> | unknown }
      >;
      return await tools.get("simulate_host_alert")?.execute({ scenario: "offline", hostId: "ci-node" });
    });
    expect((simResult as { scenario: string; status: string }).scenario).toBe("offline");
    expect((simResult as { scenario: string; status: string }).status).toBe("offline");
    await expect(page.getByText("Units unverified (offline)")).toBeVisible();
  });

  test("SEO/AEO endpoints, OpenAPI 3.1, and Streamable HTTP MCP work cleanly", async ({ request }) => {
    const robots = await request.get("/robots.txt");
    expect(robots.status()).toBe(200);
    expect(await robots.text()).toContain("Sitemap: https://fleethud.iglustar.io/sitemap.xml");

    const sitemap = await request.get("/sitemap.xml");
    expect(sitemap.status()).toBe(200);
    const sitemapText = await sitemap.text();
    expect(sitemapText).toContain("https://fleethud.iglustar.io/");
    expect(sitemapText).toContain("https://fleethud.iglustar.io/privacy");

    expect(sitemapText).toContain("https://fleethud.iglustar.io/terms");
    const terms = await request.get("/terms");
    expect(terms.status()).toBe(200);
    expect(await terms.text()).toContain("Terms of Use");

    const privacy = await request.get("/privacy");
    expect(privacy.status()).toBe(200);
    const privacyHtml = await privacy.text();
    expect(privacyHtml).toContain("https://fleethud.iglustar.io/privacy");
    expect(privacyHtml).toContain("zero third-party analytics");

    const llms = await request.get("/llms.txt");
    expect(llms.status()).toBe(200);
    const llmsText = await llms.text();
    expect(llmsText).toContain("/openapi.json");
    expect(llmsText).toContain("/mcp");

    for (const specPath of ["/openapi.json", "/api/openapi.json"]) {
      const specRes = await request.get(specPath);
      expect(specRes.status()).toBe(200);
      const spec = (await specRes.json()) as { openapi: string; paths: Record<string, unknown> };
      expect(spec.openapi).toBe("3.1.0");
      expect(spec.paths["/api/health"]).toBeDefined();
      expect(spec.paths["/mcp"]).toBeDefined();
    }

    const manifestRes = await request.get("/.well-known/mcp.json");
    expect(manifestRes.status()).toBe(200);
    const manifest = (await manifestRes.json()) as { protocolVersion: string; transport: string };
    expect(manifest.transport).toBe("streamable-http");

    // Streamable HTTP MCP: initialize, ping, tools/list, public tools/call, and strict 401 on get_fleet_snapshot
    const initRes = await request.post("/mcp", {
      data: { jsonrpc: "2.0", id: 1, method: "initialize", params: {} },
    });
    expect(initRes.status()).toBe(200);
    expect(initRes.headers()["x-ratelimit-limit"]).toBe("30");

    const pingRes = await request.post("/mcp", {
      data: { jsonrpc: "2.0", id: 2, method: "ping" },
    });
    expect(pingRes.status()).toBe(200);

    const listRes = await request.post("/mcp", {
      data: { jsonrpc: "2.0", id: 3, method: "tools/list" },
    });
    expect(listRes.status()).toBe(200);
    const listJson = (await listRes.json()) as { result: { tools: Array<{ name: string }> } };
    expect(listJson.result.tools.map((t) => t.name)).toEqual(
      expect.arrayContaining([
        "inspect_demo_cluster",
        "simulate_host_alert",
        "list_alert_rule_schema",
        "get_fleet_snapshot",
      ]),
    );

    const demoCall = await request.post("/mcp", {
      data: {
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: { name: "simulate_host_alert", arguments: { hostName: "worker-01", ramPercent: 95 } },
      },
    });
    expect(demoCall.status()).toBe(200);
    const demoJson = (await demoCall.json()) as {
      result: { structuredContent: { overallSeverity: string; alertCount: number } };
    };
    expect(demoJson.result.structuredContent.overallSeverity).toBe("critical");
    expect(demoJson.result.structuredContent.alertCount).toBeGreaterThanOrEqual(1);

    const unauthSnapCall = await request.post("/mcp", {
      data: {
        jsonrpc: "2.0",
        id: 5,
        method: "tools/call",
        params: { name: "get_fleet_snapshot", arguments: {} },
      },
    });
    expect(unauthSnapCall.status()).toBe(401);
  });

  for (const theme of THEMES) {
    for (const viewport of [
      { name: "desktop-1440", width: 1440, height: 900 },
      { name: "mobile-390", width: 390, height: 844 },
    ]) {
      test(`${theme} mode at ${viewport.name}: no overflow, readable text, clean console`, async ({
        page,
      }) => {
        const errors = collectErrors(page);
        await page.setViewportSize(viewport);
        await page.goto("/", { waitUntil: "networkidle" });
        if (theme === "dark") await page.getByRole("button", { name: "Dark theme" }).click();
        await expect.poll(() => groundOf(page)).toBe(GROUND[theme]);

        const maxScroll = await page.evaluate(
          () => document.documentElement.scrollHeight - window.innerHeight,
        );
        for (const pct of [0, 25, 50, 75, 100]) {
          await page.evaluate(
            (y) => window.scrollTo({ top: y, behavior: "instant" }),
            Math.round((maxScroll * pct) / 100),
          );
          await page.waitForTimeout(700);
          expect(
            await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
            `Horizontal overflow at ${pct}%`,
          ).toBeLessThanOrEqual(0);
          await page.screenshot({
            path: `test-results/landing-${theme}-${viewport.name}-${pct}.png`,
          });
        }
        expect(await lowContrastText(page)).toEqual([]);
        expect(errors).toEqual([]);
      });
    }
  }

  test("opens in light even when the OS prefers dark, then remembers the toggle without a flash", async ({
    browser,
    baseURL,
  }) => {
    const context = await browser.newContext({ baseURL, colorScheme: "dark" });
    const page = await context.newPage();
    // Record the theme at the moment the parser reaches <body>, before anything can paint
    await context.addInitScript(() => {
      new MutationObserver((_, observer) => {
        if (!document.body) return;
        observer.disconnect();
        (window as unknown as { __firstTheme?: string }).__firstTheme =
          document.documentElement.dataset.theme;
      }).observe(document, { childList: true, subtree: true });
    });
    const firstTheme = () =>
      page.evaluate(() => (window as unknown as { __firstTheme?: string }).__firstTheme);

    await page.goto("/", { waitUntil: "networkidle" });
    expect(await firstTheme()).toBe("light");
    expect(await groundOf(page)).toBe(GROUND.light);
    expect(await page.evaluate(() => localStorage.getItem("fleethud-theme"))).toBeNull();

    const toggle = page.getByRole("button", { name: "Dark theme" });
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(await page.evaluate(() => localStorage.getItem("fleethud-theme"))).toBe("dark");

    await page.reload({ waitUntil: "networkidle" });
    expect(await firstTheme()).toBe("dark");
    expect(await groundOf(page)).toBe(GROUND.dark);

    // The console shares the choice, in both directions
    await page.goto("/console", { waitUntil: "networkidle" });
    expect(await firstTheme()).toBe("dark");
    expect(await groundOf(page)).toBe(GROUND.dark);
    expect(await lowContrastText(page)).toEqual([]);
    await page.screenshot({ path: "test-results/console-auth-dark-1440.png" });
    await page.getByRole("button", { name: "Dark theme" }).click();
    await expect.poll(() => groundOf(page)).toBe(GROUND.light);
    await page.reload({ waitUntil: "networkidle" });
    expect(await firstTheme()).toBe("light");
    await context.close();
  });

  test("night recorder scrubs with scroll and stays honest about the gap", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/", { waitUntil: "networkidle" });
    const night = page.locator("#night");
    const scrub = (p: number) =>
      night.evaluate((el, p) => {
        const top = el.getBoundingClientRect().top + window.scrollY;
        window.scrollTo({
          top: top + (el.clientHeight - window.innerHeight) * p,
          behavior: "instant",
        });
      }, p);

    await scrub(0);
    await expect(night.locator("[data-clock]")).toHaveText("23:40");
    await expect(night.getByText("worker-01 is offline")).toBeHidden();
    await scrub(1);
    await expect(night.locator("[data-clock]")).toHaveText("02:10");
    await expect(night.getByText("worker-01 is offline")).toBeVisible();
    await expect(night.locator("[data-value]").first()).toHaveText("no data");
  });

  test("reduced motion shows the whole night at once, unpinned", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/", { waitUntil: "networkidle" });
    const night = page.locator("#night");
    await expect(night.locator("[data-caption]").first()).toBeVisible();
    await expect(night.locator("[data-caption]").last()).toBeVisible();
    expect(await night.evaluate((el) => el.clientHeight)).toBeLessThan(1400);
  });
});

test.describe("FleetHUD Cloud Console Auth, API 401, and Tenant Isolation", () => {
  test("public /api/health returns 200 with D1 status and unauthenticated fleet endpoints strictly return 401", async ({
    request,
  }) => {
    const healthRes = await request.get("/api/health");
    expect(healthRes.status()).toBe(200);
    const healthJson = (await healthRes.json()) as {
      ok: boolean;
      service: string;
      d1: boolean;
      timestamp: string;
    };
    expect(healthJson.ok).toBe(true);
    expect(healthJson.service).toBe("fleethud");
    expect(healthJson.d1).toBe(true);
    expect(typeof healthJson.timestamp).toBe("string");

    // Unknown /api/* routes must return JSON 404, never HTML
    const missingGet = await request.get("/api/__nonexistent__");
    expect(missingGet.status()).toBe(404);
    expect(missingGet.headers()["content-type"]).toContain("application/json");
    expect(await missingGet.json()).toEqual({ error: "Not found" });

    const missingPost = await request.post("/api/__nonexistent__", { data: {} });
    expect(missingPost.status()).toBe(404);
    expect(missingPost.headers()["content-type"]).toContain("application/json");
    expect(await missingPost.json()).toEqual({ error: "Not found" });

    for (const path of [
      "/api/fleet/hosts",
      "/api/fleet/rules",
      "/api/fleet/tokens",
      "/api/fleet/snapshot",
    ]) {
      const res = await request.get(path);
      expect(res.status(), `Expected 401 on ${path}`).toBe(401);
    }

    const fakeBearer = await request.get("/api/fleet/snapshot", {
      headers: { Authorization: "Bearer fh_live_00000000000000000000000000000000" },
    });
    expect(fakeBearer.status()).toBe(401);
  });

  test("full signup, host/rule/token CRUD, Bearer snapshot, magic link preview, and cross-tenant isolation", async ({
    browser,
    baseURL,
  }) => {
    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const emailA = `founder-a-${suffix}@fleethud.test`;
    const emailB = `founder-b-${suffix}@fleethud.test`;
    const password = "SiennaFleetPassword2026!";

    const ctxA = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
    const pageA = await ctxA.newPage();
    const consoleErrors = collectErrors(pageA);

    await pageA.goto("/console", { waitUntil: "networkidle" });
    await pageA.screenshot({ path: "test-results/console-auth-1440.png", fullPage: false });

    // 1. Sign up User A
    await pageA.getByRole("tab", { name: "Create account" }).click();
    await pageA.getByLabel("Name").fill("Founder Alpha");
    await pageA.getByLabel("Work email").fill(emailA);
    await pageA.getByLabel("Password").fill(password);
    await pageA.getByRole("button", { name: "Create FleetHUD account" }).click();

    await expect(pageA.getByTestId("console-user-email")).toContainText(emailA);

    // 2. Register a host as User A
    await pageA.getByLabel("Host name").fill("alpha-worker-01");
    await pageA.getByLabel("Collector endpoint URL").fill("http://127.0.0.1:9420/v1/host");
    await pageA.getByRole("button", { name: "Register host" }).click();
    await expect(pageA.getByText("alpha-worker-01 · Agent Runner")).toBeVisible();

    // 3. Add an alert rule as User A
    await pageA.getByLabel("Alert rule name").fill("Alpha RAM Guard");
    await pageA.getByRole("button", { name: "Add alert rule" }).click();
    await expect(pageA.getByText("Alpha RAM Guard", { exact: true })).toBeVisible();

    // 4. Mint a Keychain Bearer token as User A and verify /api/fleet/snapshot with Bearer auth
    await pageA.getByLabel("Token label").fill("Alpha MacBook");
    await pageA.getByRole("button", { name: "Mint token" }).click();
    const rawToken = (await pageA.getByTestId("minted-token-value").textContent())?.trim() || "";
    expect(rawToken.startsWith("fh_live_")).toBe(true);

    expect(await lowContrastText(pageA)).toEqual([]);
    await pageA.screenshot({ path: "test-results/console-workspace-1440.png", fullPage: true });
    await pageA.setViewportSize({ width: 390, height: 844 });
    expect(
      await pageA.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0);
    await pageA.screenshot({ path: "test-results/console-workspace-390.png", fullPage: true });
    await pageA.setViewportSize({ width: 1440, height: 900 });
    await pageA.getByRole("button", { name: "Dark theme" }).click();
    await expect.poll(() => groundOf(pageA)).toBe(GROUND.dark);
    await pageA.waitForTimeout(400); // let the theme crossfade finish before the screenshot
    expect(await lowContrastText(pageA)).toEqual([]);
    await pageA.screenshot({ path: "test-results/console-workspace-dark-1440.png", fullPage: true });
    expect(consoleErrors).toEqual([]);

    const snapRes = await pageA.request.get("/api/fleet/snapshot", {
      headers: { Authorization: `Bearer ${rawToken}` },
    });
    expect(snapRes.status()).toBe(200);
    const snapJson = (await snapRes.json()) as {
      schemaVersion: number;
      hosts: Array<{ id: string; name: string; reachability: string; cpuPercent: number }>;
      alertRules?: Array<{ name: string }>;
    };
    expect(snapJson.schemaVersion).toBe(1);
    expect(snapJson.hosts.some((h) => h.name === "alpha-worker-01")).toBe(true);
    // Honest initial state: newly registered hosts await first ingest reading
    expect(snapJson.hosts[0].reachability).toBe("offline");
    expect(snapJson.alertRules?.some((r) => r.name === "Alpha RAM Guard")).toBe(true);
    const userAHostId = snapJson.hosts[0].id;

    // Push a real reading via authenticated POST /api/fleet/ingest and confirm snapshot updates
    const ingestRes = await pageA.request.post("/api/fleet/ingest", {
      headers: { Authorization: `Bearer ${rawToken}` },
      data: {
        hostId: userAHostId,
        reachability: "online",
        cpuPercent: 42,
        ramPercent: 61,
        diskPercent: 37,
        backupState: "fresh",
      },
    });
    expect(ingestRes.status()).toBe(200);
    const updatedSnap = (await (
      await pageA.request.get("/api/fleet/snapshot", {
        headers: { Authorization: `Bearer ${rawToken}` },
      })
    ).json()) as { hosts: Array<{ reachability: string; cpuPercent: number }> };
    expect(updatedSnap.hosts[0].reachability).toBe("online");
    expect(updatedSnap.hosts[0].cpuPercent).toBe(42);

    // Verify MCP get_fleet_snapshot succeeds with User A's minted Bearer token
    const authMcpSnap = await pageA.request.post("/mcp", {
      headers: { Authorization: `Bearer ${rawToken}` },
      data: {
        jsonrpc: "2.0",
        id: 99,
        method: "tools/call",
        params: { name: "get_fleet_snapshot", arguments: {} },
      },
    });
    expect(authMcpSnap.status()).toBe(200);
    const authMcpJson = (await authMcpSnap.json()) as {
      result: { structuredContent: { hostCount: number } };
    };
    expect(authMcpJson.result.structuredContent.hostCount).toBe(1);

    // 5. Cross-tenant isolation check with User B in isolated browser context
    const ctxB = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
    const pageB = await ctxB.newPage();
    await pageB.goto("/console", { waitUntil: "networkidle" });
    await pageB.getByRole("tab", { name: "Create account" }).click();
    await pageB.getByLabel("Name").fill("Founder Beta");
    await pageB.getByLabel("Work email").fill(emailB);
    await pageB.getByLabel("Password").fill(password);
    await pageB.getByRole("button", { name: "Create FleetHUD account" }).click();
    await expect(pageB.getByTestId("console-user-email")).toContainText(emailB);

    // User B MUST NOT see User A's host or rule
    await expect(pageB.getByText("alpha-worker-01")).toHaveCount(0);
    await expect(pageB.getByText("Alpha RAM Guard")).toHaveCount(0);

    // User B attempting to delete User A's host MUST get 404 (tenant-isolated D1 query)
    const crossDeleteStatus = await pageB.evaluate(async (id) => {
      const res = await fetch(`/api/fleet/hosts?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      return res.status;
    }, userAHostId);
    expect(crossDeleteStatus).toBe(404);
    await ctxB.close();

    // 6. Sign out User A and verify Magic Link preview sign-in roundtrip
    await pageA.getByRole("button", { name: "Sign out" }).click();
    await expect(pageA.getByRole("heading", { name: "FleetHUD Cloud Console" })).toBeVisible();

    const afterSignOut = await pageA.request.get("/api/fleet/hosts");
    expect(afterSignOut.status()).toBe(401);

    await pageA.getByRole("tab", { name: "Magic link" }).click();
    await pageA.getByLabel("Work email").fill(emailA);
    await pageA.getByRole("button", { name: "Send magic sign-in link" }).click();
    const previewLink = pageA.getByTestId("magic-link-preview");
    await expect(previewLink).toBeVisible();
    await previewLink.click();

    await expect(pageA.getByTestId("console-user-email")).toContainText(emailA);
    // Confirm User A's host still exists intact after User B's blocked delete attempt
    await expect(pageA.getByText("alpha-worker-01 · Agent Runner")).toBeVisible();

    await ctxA.close();
  });
});
