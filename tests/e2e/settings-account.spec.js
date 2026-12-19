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
  const email = freshEmail("export");
  await signUpAndOnboard(page, { displayName: "Export Tester", email });

  await openNavIfMobile(page);
  await page.getByRole("link", { name: "Settings" }).click();
  await page.waitForURL("**/settings");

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

test("deleting an account removes it for real -- login afterward fails", async ({ page }) => {
  const email = freshEmail("delete");
  const password = "Test-password-123!";
  await signUpAndOnboard(page, { displayName: "Delete Tester", email, password });

  await openNavIfMobile(page);
  await page.getByRole("link", { name: "Settings" }).click();
  await page.waitForURL("**/settings");

  await page.getByRole("button", { name: "Delete my account" }).click();
  await page.getByPlaceholder('Type "DELETE" to confirm').fill("DELETE");
  await page.getByRole("button", { name: "Permanently delete" }).click();

  await page.waitForURL("/");

  // The account must be genuinely gone, not just signed out of this tab.
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByText("Incorrect email or password.")).toBeVisible();
});
