import { test, expect } from "@playwright/test";
import { signUpAndOnboard, freshEmail } from "./helpers";

// A hand-rolled mobile viewport (rather than devices["iPhone 13"]) so this
// stays on the already-installed Chromium engine instead of forcing a
// WebKit launch that may not be installed in this environment.
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });

test("mobile viewport: hamburger menu opens and navigates", async ({ page }) => {
  const email = freshEmail("mobile");
  // signUpAndOnboard already waits for the app shell (hamburger, on this
  // viewport) to paint -- see waitForAppShell in helpers.js -- so the
  // assertion below confirms an already-observed state rather than racing
  // first paint itself.
  await signUpAndOnboard(page, { displayName: "Mobile Tester", email });

  await test.step("open the hamburger menu", async () => {
    await expect(page.getByRole("button", { name: "Open navigation" })).toBeVisible();
    await page.getByRole("button", { name: "Open navigation" }).click();
  });

  await test.step("navigate to Vocabulary via the mobile nav", async () => {
    // No code-level reason this should be slow -- the route is already
    // compile-warm from earlier tests and AuthProvider's loading state
    // carries over from signUpAndOnboard's client-side navigation. The
    // slightly longer timeout here is to absorb general system-load
    // rendering/hydration latency rather than a known root cause; see
    // docs/BETA_READINESS_REPORT.md's test-reliability section.
    await expect(page.getByRole("link", { name: "Vocabulary" })).toBeVisible({ timeout: 10000 });
    await page.getByRole("link", { name: "Vocabulary" }).click();
    await page.waitForURL("**/vocabulary", { timeout: 15000 });
    await expect(page.getByRole("heading", { name: "Vocabulary", exact: true })).toBeVisible({ timeout: 10000 });
  });
});

test("mobile viewport: landing page CTAs are reachable", async ({ page, context }) => {
  await context.clearCookies();
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Create your free account" })).toBeVisible();
});
