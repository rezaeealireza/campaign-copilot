import { defineConfig, devices } from "@playwright/test";

import { resolveBasePath } from "./next.config";

const port = Number.parseInt(process.env.PORT ?? "4173", 10);
const basePath = resolveBasePath(process.env.NEXT_PUBLIC_BASE_PATH, false);
const baseURL = `http://127.0.0.1:${port}${basePath}/`;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: process.env.CI ? 1 : undefined,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      // Uses the installed Google Chrome (present locally and on GitHub-hosted runners).
      use: { ...devices["Desktop Chrome"], channel: "chrome" },
    },
  ],
  webServer: {
    command: "pnpm preview",
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
