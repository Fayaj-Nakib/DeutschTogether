import { test, expect } from "@playwright/test";
import { signUpAndOnboard, freshEmail } from "./helpers";

test("theme toggle works from a system dark preference and persists", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await signUpAndOnboard(page, { displayName: "Theme Tester", email: freshEmail("theme") });
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.getByRole("button", { name: "Toggle dark mode" }).click();
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  await page.reload();
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  await page.getByRole("button", { name: "Toggle dark mode" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.getByRole("link", { name: "Skip to content" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("main")).toBeFocused();
});

test("existing PWA caches the shell for offline use without caching Supabase data", async ({ page, context }) => {
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    await caches.open("unrelated-app-cache");
    await caches.open("deutschtogether-shell-obsolete");
    await (await navigator.serviceWorker.ready).unregister();
  });
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).includes("deutschtogether-shell-obsolete"))).toBe(false);
  expect(await page.evaluate(async () => (await caches.keys()).includes("unrelated-app-cache"))).toBe(true);
  // Reload once the newly registered worker actually controls this client, so
  // the /_next/static/*.js requests deterministically pass through sw.js's
  // fetch handler instead of racing clients.claim() after unregister().
  await page.reload();
  const manifest = await page.evaluate(async () => (await fetch("/manifest.webmanifest")).json());
  expect(manifest.display).toBe("standalone");
  expect(manifest.start_url).toBe("/dashboard");
  for (const icon of manifest.icons) {
    expect((await page.request.get(icon.src)).ok()).toBe(true);
  }
  // sw.js caches each _next/static/ chunk via event.waitUntil(cache.put(...))
  // as it's fetched -- genuinely slower than the default 5s poll under system
  // load (same category of flake as waitForAppShell's doc comment describes),
  // not a product bug, so this is sized for a slower moment rather than loosened.
  await expect.poll(() => page.evaluate(async () => {
    const keys = await caches.keys();
    const urls = (await Promise.all(keys.filter((k) => k.startsWith("deutschtogether-shell-")).map(async (k) => (await (await caches.open(k)).keys()).map((r) => r.url)))).flat();
    return urls.some((url) => url.includes("/_next/static/") && url.endsWith(".js"));
  }), { timeout: 15000 }).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("link", { name: "Create your free account" })).toBeVisible();
  await context.setOffline(false);
  const cached = await page.evaluate(async () => {
    const keys = await caches.keys();
    return (await Promise.all(keys.filter((k) => k.startsWith("deutschtogether-shell-")).map(async (k) => (await (await caches.open(k)).keys()).map((r) => r.url)))).flat();
  });
  expect(cached.every((url) => new URL(url).origin === new URL(page.url()).origin)).toBe(true);
  expect(cached.some((url) => /auth\/v1|rest\/v1/.test(url))).toBe(false);
});

test("dashboard puts a time-appropriate review first and recovers from a failed request", async ({ page }) => {
  await signUpAndOnboard(page, { displayName: "Planner Tester", email: freshEmail("planner-ui") });
  await page.goto("/grammar");
  await page.getByRole("button", { name: "Add to spaced review" }).first().click();
  await expect(page.getByText("Pattern added to your review queue")).toBeVisible();
  await page.route("**/rest/v1/exercise_attempts?*", (route) => route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ message: "Temporary connection failure" }) }));
  await page.goto("/dashboard");
  // @supabase/postgrest-js retries a GET that fails with 503/520 up to 3
  // times with exponential backoff (1s, 2s, 4s) before surfacing the error
  // (see node_modules/@supabase/postgrest-js/src/PostgrestBuilder.ts) -- a
  // real resilience feature, not a bug, but it means a *persistent* 503
  // takes ~8s to exhaust retries. Scoped to main so this never depends on
  // Next's own always-present (and, until this resolves, empty) route
  // announcer, which also has role="alert".
  await expect(page.locator("main").getByRole("alert")).toContainText("Could not load your dashboard", { timeout: 15000 });
  await page.unroute("**/rest/v1/exercise_attempts?*");
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await page.getByRole("button", { name: "~15 min", exact: true }).click();
  await expect(page.getByRole("button", { name: "~15 min", exact: true })).toHaveAttribute("aria-pressed", "true");
  const recommendation = page.locator('main [aria-live="polite"]');
  await expect(recommendation).toContainText("due cards");
  await expect(recommendation.getByRole("link", { name: "Start focused review" })).toHaveAttribute("href", "/practice?minutes=15");
  const primary = await recommendation.boundingBox();
  const assignment = await page.getByRole("heading", { name: "Today's assignment" }).boundingBox();
  expect(primary.y).toBeLessThan(assignment.y);
  await recommendation.getByRole("link").click();
  await expect(page.getByText("1 remaining")).toBeVisible();
});
