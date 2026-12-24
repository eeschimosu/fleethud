import { expect, test } from "@playwright/test";

const VIEWPORTS = [
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "mobile-390", width: 390, height: 844 },
];

for (const viewport of VIEWPORTS) {
  for (const theme of ["light", "dark"] as const) {
    test(`playground at ${viewport.name}, ${theme}: build it, break it, take it home`, async ({
      page,
      context,
    }) => {
      const errors: string[] = [];
      page.on("console", (msg) => msg.type() === "error" && errors.push(msg.text()));
      page.on("pageerror", (err) => errors.push(err.message));
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.setViewportSize(viewport);
      await page.addInitScript((t) => localStorage.setItem("fleethud-theme", t), theme);
      await page.goto("/#playground", { waitUntil: "networkidle" });

      const play = page.locator("#playground");
      const machine = (name: string) => play.locator(`[data-machine="${name}"]`);
      const shot = (name: string) =>
        page.screenshot({ path: `test-results/playground-${name}-${theme}-${viewport.name}.png` });
      const clipboard = () => page.evaluate(() => navigator.clipboard.readText());

      // It runs by itself
      const clock = play.getByTestId("sim-clock");
      const before = await clock.textContent();
      await expect(clock).not.toHaveText(before!);
      await expect(play.getByText("All quiet. Break something.")).toBeVisible();
      await shot("quiet");

      // Build
      await play.getByRole("button", { name: "Add GPU server" }).click();
      const name = play.getByRole("textbox", { name: "Name of gpu-02" });
      await name.fill("Render Box!");
      await name.press("Enter");
      await expect(machine("render-box")).toBeVisible();
      await machine("macbook-01").getByRole("button", { name: "Remove macbook-01" }).click();
      await expect(play.getByRole("list", { name: "Machines" }).getByRole("listitem")).toHaveCount(
        4,
      );
      await play.getByRole("button", { name: "More Codex accounts" }).click();
      await expect(play.getByRole("img", { name: /^Codex B: / })).toBeVisible();

      // Break
      await machine("render-box").getByRole("button", { name: "Leak memory" }).click();
      await machine("server-01").getByRole("button", { name: "Unplug" }).click();
      await play.getByRole("button", { name: "Burn a quota" }).click();
      const alerts = play.getByRole("list", { name: "Alerts" });
      await expect(alerts.getByText(/^server-01 is offline/)).toBeVisible();
      await expect(alerts.getByText(/^render-box RAM at/)).toBeVisible({ timeout: 25_000 });
      await expect(alerts.getByText(/^Claude A at/)).toBeVisible({ timeout: 25_000 });
      await play.getByRole("button", { name: "Pause" }).click();
      await play
        .getByTestId("fleet-stage")
        .evaluate((el) => el.scrollIntoView({ behavior: "instant" }));
      await shot("broken");
      const frozen = await clock.textContent();
      await page.waitForTimeout(1500);
      await expect(clock).toHaveText(frozen!);
      await machine("server-01").getByRole("button", { name: "Restart" }).click();
      await expect(alerts.getByText(/^server-01 is offline/)).toBeHidden();

      // Take it home: the commands name the machines from above
      const steps = play.getByRole("list", { name: "Setup steps" });
      await expect(steps).toContainText("brew tap eeschimosu/fleethud");
      await expect(steps).toContainText("127.0.0.1:9420 render-box");
      await play.getByRole("button", { name: "Copy the whole setup" }).click();
      await expect(play.getByRole("button", { name: "Copied" })).toBeVisible();
      expect(await clipboard()).toContain('"id": "render-box"');
      await play.getByText("Tailscale", { exact: true }).click();
      await play.getByLabel("Your tailnet name").fill("nope");
      await expect(play.getByText("It looks like tail1a2b.ts.net.")).toBeVisible();
      await play.getByLabel("Your tailnet name").fill("tail1a2b.ts.net");
      await expect(steps).toContainText("https://render-box.tail1a2b.ts.net");
      await play.getByText("Nix", { exact: true }).click();
      await expect(steps).toContainText("services.fleethud-agent");
      await play.locator("#setup").evaluate((el) => el.scrollIntoView({ behavior: "instant" }));
      await shot("nix");
      await play.getByText("SSH", { exact: true }).click();
      await expect(steps).toContainText("scripts/ssh-install.sh server-01 gpu-01 render-box");
      const download = page.waitForEvent("download");
      await play.getByRole("button", { name: "Download fleet.json" }).click();
      expect((await download).suggestedFilename()).toBe("fleet.json");
      await play.locator("#setup").evaluate((el) => el.scrollIntoView({ behavior: "instant" }));
      await shot("setup");

      // Share it: the link rebuilds the same fleet in a fresh page
      await play.getByRole("button", { name: "Share this fleet" }).click();
      await expect(play.getByRole("button", { name: "Link copied" })).toBeVisible();
      const fresh = await context.newPage();
      await fresh.goto(await clipboard(), { waitUntil: "networkidle" });
      await expect(fresh.locator('[data-machine="render-box"]')).toBeVisible();
      await expect(fresh.getByRole("heading", { name: /^Build your fleet/ })).toBeInViewport();
      await expect(fresh.getByRole("img", { name: /^Codex B: / })).toBeVisible();

      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
      ).toBeLessThanOrEqual(0);
      expect(errors).toEqual([]);
    });
  }
}

test("the header fits a tablet", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto("/", { waitUntil: "networkidle" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  await expect(page.getByRole("link", { name: "Playground" })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("link", { name: "Console", exact: true })).toBeInViewport({
    ratio: 1,
  });
});

test("reduced motion starts the playground paused", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/#playground", { waitUntil: "networkidle" });
  await expect(page.getByRole("button", { name: "Run", exact: true })).toBeVisible();
  await expect(page.getByTestId("sim-clock")).toHaveText("23:40");
});

test("MCP generate_fleet_setup returns the same setup, and refuses junk", async ({ request }) => {
  const call = async (args: object) => {
    const params = { name: "generate_fleet_setup", arguments: args };
    const data = { jsonrpc: "2.0", id: 1, method: "tools/call", params };
    return (await request.post("/mcp", { data })).json();
  };
  const machines = [{ kind: "gpu", name: "a; $(id)" }, { kind: "macbook" }];
  const ok = await call({ machines, method: "ssh" });
  expect(ok.result.content[0].text).toContain("ssh-install.sh a-id\n");
  expect(ok.result.structuredContent.steps.at(-1).title).toBe("Connect the app");
  expect((await call({ machines: [{ kind: "toaster" }] })).error.code).toBe(-32602);
  expect((await call({})).error.code).toBe(-32602);
});
