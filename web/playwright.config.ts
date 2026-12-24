import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  timeout: 45_000,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL || "http://127.0.0.1:8791",
    channel: process.env.CI ? undefined : "chrome",
    trace: "off",
  },
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command:
          "pnpm wrangler dev --port 8791 --ip 127.0.0.1 --local --var BETTER_AUTH_SECRET:local-playwright-ephemeral-test-secret-0123456789 --var APP_URL:http://127.0.0.1:8791 --var ALLOW_MAGIC_PREVIEW:1",
        url: "http://127.0.0.1:8791/",
        reuseExistingServer: false,
        timeout: 45_000,
      },
});
