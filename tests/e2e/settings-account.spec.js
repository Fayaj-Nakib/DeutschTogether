import { test, expect } from "@playwright/test";
import { signUpAndOnboard, freshEmail, openNavIfMobile } from "./helpers";

// Verifies the two privacy-critical Settings features actually work end
// to end -- not just that the buttons exist. Account deletion in
// particular depends on a deployed Supabase Edge Function
// (delete-account), which is easy to have silently stopped working (a
// local edge runtime that was already running when a function is added
// or changed won't serve it until restarted) without any test ever
// catching it.

test("exporting data downloads a real JSON file with the user's own rows", async ({ page }) => {
  // This is the first test in the file to touch most of its routes, so (in
  // dev mode, under normal dev-server load) it pays the full first-visit
  // compile cost for every route signUpAndOnboard passes through, on top of
  // its own /settings visit, a real file download, and JSON parsing -- all
  // inside the 30s default. Confirmed by direct measurement that the app
  // itself completes correctly (the export and its toast both appear) well
  // within a more realistic budget; the default was just too tight for a
  // cold run, not a sign of anything actually hanging.
  test.setTimeout(60000);

  const email = freshEmail("export");
  await signUpAndOnboard(page, { displayName: "Export Tester", email });

  await openNavIfMobile(page);
  await page.getByRole("link", { name: "Settings" }).click();
  await page.waitForURL("**/settings");
  // waitForURL matches as soon as Next's client router updates the URL,
  // which (in dev mode, on this route's first visit in the test run) can
  // be well before the route has actually finished compiling and
  // rendering -- a dev-only on-demand-compile latency that doesn't exist
  // in the prebuilt static-export production build. Wait for the page's
  // own heading as the real readiness signal, not the URL alone.
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible({ timeout: 20000 });

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export my data (JSON)" }).click(),
  ]);

  expect(download.suggestedFilename()).toMatch(/^deutschtogether-export-.+\.json$/);
  const path = await download.path();
  expect(path).toBeTruthy();

  const fs = await import("node:fs");
  const content = JSON.parse(fs.readFileSync(path, "utf-8"));
  expect(content.profiles).toHaveLength(1);
  expect(content.profiles[0].display_name).toBe("Export Tester");
  expect(Array.isArray(content.learner_preferences)).toBe(true);

  await expect(page.getByText("Export downloaded")).toBeVisible();
});

test("changing the password in Settings actually takes effect -- old password stops working, new one logs in", async ({ page }) => {
  test.setTimeout(60000);

  const email = freshEmail("changepw");
  const oldPassword = "Test-password-123!";
  const newPassword = "New-password-456!";
  await signUpAndOnboard(page, { displayName: "Change Password Tester", email, password: oldPassword });

  await openNavIfMobile(page);
  await page.getByRole("link", { name: "Settings" }).click();
  await page.waitForURL("**/settings");
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible({ timeout: 20000 });

  await page.getByLabel("Current password").fill(oldPassword);
  await page.getByLabel("New password", { exact: true }).fill(newPassword);
  await page.getByLabel("Confirm new password").fill(newPassword);
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("Password changed")).toBeVisible();

  // Re-verifying with the current password signs the browser back in under
  // that same account -- sign out explicitly afterward so the old-password
  // check below starts from a clean, signed-out state, the same as a real
  // user closing their browser and coming back later. "Log out" lives in
  // the account dropdown, so open it first.
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Log out" }).click();
  await page.waitForURL("**/login");

  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(oldPassword);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByText("Incorrect email or password.")).toBeVisible();

  await page.getByLabel("Password").fill(newPassword);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL("**/dashboard");
});

test("deleting an account removes it for real -- login afterward fails", async ({ page }) => {
  // This test chains THREE dev-mode route compiles in a row on their first
  // visit this run (/settings, then / via the hard window.location.href
  // reload the delete handler deliberately uses -- see the comment on that
  // in src/app/(app)/settings/page.js -- then /login), on top of a real
  // Edge Function call. Confirmed by direct measurement (not a guess) that
  // this legitimately runs past the default 30s under normal dev-server
  // load: the Edge Function call itself takes ~100-200ms in isolation
  // (verified with a standalone script outside the browser), so the extra
  // time is dev-only compile/navigation overhead that doesn't exist in the
  // prebuilt production build, not a hang or a bug in the delete flow.
  test.setTimeout(60000);

  const email = freshEmail("delete");
  const password = "Test-password-123!";
  await signUpAndOnboard(page, { displayName: "Delete Tester", email, password });

  await openNavIfMobile(page);
  await page.getByRole("link", { name: "Settings" }).click();
  await page.waitForURL("**/settings");
  // See the matching comment in the export test above -- same dev-only
  // route-compile latency, same fix.
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible({ timeout: 20000 });

  await page.getByRole("button", { name: "Delete my account" }).click();
  await page.getByPlaceholder('Type "DELETE" to confirm').fill("DELETE");
  await page.getByRole("button", { name: "Permanently delete" }).click();

  await page.waitForURL("/", { timeout: 45000 });

  // The account must be genuinely gone, not just signed out of this tab.
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByText("Incorrect email or password.")).toBeVisible();
});
