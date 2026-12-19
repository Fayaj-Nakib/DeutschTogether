import { test, expect } from "@playwright/test";
import { signUpAndOnboard, freshEmail } from "./helpers";

// A hand-rolled mobile viewport (rather than devices["iPhone 13"]) so this
// stays on the already-installed Chromium engine instead of forcing a
// WebKit launch that may not be installed in this environment.
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });

test("mobile viewport: hamburger menu opens and navigates", async ({ page }) => {
  const email = freshEmail("mobile");
  await signUpAndOnboard(page, { displayName: "Mobile Tester", email });

  await expect(page.getByRole("button", { name: "Open navigation" })).toBeVisible();
  await page.getByRole("button", { name: "Open navigation" }).click();

  await expect(page.getByRole("link", { name: "Vocabulary" })).toBeVisible();
  await page.getByRole("link", { name: "Vocabulary" }).click();
  await page.waitForURL("**/vocabulary");
  await expect(page.getByRole("heading", { name: "Vocabulary" })).toBeVisible();
});

test("mobile viewport: landing page CTAs are reachable", async ({ page, context }) => {
  await context.clearCookies();
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Create your free account" })).toBeVisible();
});
