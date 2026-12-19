import { defineConfig, devices } from "@playwright/test";

// E2E_BASE_URL points the whole suite at an already-running deployment
// (e.g. a disposable staging site, per docs/DEPLOYMENT.md Step 6) instead
// of a local dev server. E2E_PORT is ignored when it's set, since there's
// no local port to assume. Default behavior (nothing set) is unchanged:
// http://localhost:3417 against a locally-run dev server.
const PORT = process.env.E2E_PORT || 3417;
const BASE_URL = process.env.E2E_BASE_URL || `http://localhost:${PORT}`;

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
  // Assumes something is already serving BASE_URL -- see docs/TESTING.md.
  // Locally that's `npm run dev` (or build+start) on PORT; against
  // E2E_BASE_URL it's whatever's already deployed there. We don't let
  // Playwright manage a server here either way: locally it also depends on
  // a local Supabase instance being up, and against E2E_BASE_URL there's no
  // local process to start at all.
});
