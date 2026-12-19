import { defineConfig, devices } from "@playwright/test";

const PORT = process.env.E2E_PORT || 3417;
const BASE_URL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium-desktop",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      // Pixel 5 (Chromium-based) rather than an iPhone preset, so mobile
      // coverage doesn't require installing the WebKit browser too.
      name: "mobile-viewport",
      use: { ...devices["Pixel 5"] },
    },
  ],
  // Assumes `npm run dev` (or build+start) is already running on PORT --
  // see docs/TESTING.md. We don't let Playwright manage the dev server
  // here because it also depends on a local Supabase instance being up.
});
