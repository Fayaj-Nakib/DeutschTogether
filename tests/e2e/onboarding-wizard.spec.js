import { test, expect } from "@playwright/test";
import { inviteToBeta, freshEmail, openNavIfMobile, waitForAppShell } from "./helpers";

// The onboarding wizard (2026-12-21 learner-experience redesign, priority
// 4) replaced one long single-page form with four short steps, each with
// its own field types (choice buttons, goal chips, minute presets) instead
// of raw selects/text inputs throughout. signUpAndOnboard (used by nearly
// every other E2E test) only ever clicks through on the defaults -- this
// test is the one place that actually interacts with the new controls and
// confirms a non-default path saves correctly, by checking Settings
// afterward reflects exactly what was chosen.
test("choosing non-default answers in the onboarding wizard actually saves them", async ({ page }) => {
  test.setTimeout(60000);
  const email = freshEmail("wizard");
  const password = "Test-password-123!";
  await inviteToBeta(email);

  await page.goto("/signup");
  await page.getByLabel("Display name").fill("Wizard Tester");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL("**/onboarding", { timeout: 15000 });

  // Step 1: "About you" -- say I already know some German, then refine to B1.
  await expect(page.getByText("Step 1 of 4: About you")).toBeVisible();
  await page.getByText("Yes, I know some German").click();
  await page.getByLabel("Which level is closest to where you are now?").click();
  await page.getByRole("option", { name: "B1", exact: true }).click();
  await page.getByRole("button", { name: "Next" }).click();

  // Step 2: "Your goal" -- pick a goal chip and a target level.
  await expect(page.getByText("Step 2 of 4: Your goal")).toBeVisible();
  await page.getByRole("button", { name: "Pass an exam" }).click();
  await page.getByRole("button", { name: "B2", exact: true }).click();
  await page.getByRole("button", { name: "Next" }).click();

  // Step 3: "Your schedule" -- a non-default minutes choice.
  await expect(page.getByText("Step 3 of 4: Your schedule")).toBeVisible();
  await page.getByRole("button", { name: "~45 min" }).click();
  await page.getByRole("button", { name: "Next" }).click();

  // Step 4: "Finishing touches" -- leave defaults and finish.
  await expect(page.getByText("Step 4 of 4: Finishing touches")).toBeVisible();
  await page.getByRole("button", { name: "Start learning" }).click();
  await page.waitForURL("**/dashboard", { timeout: 15000 });
  await waitForAppShell(page);

  // Confirm every non-default choice actually saved, via Settings' own
  // "Learning preferences" editor (a second, independent read path, not
  // just trusting the wizard's own optimistic state).
  await openNavIfMobile(page);
  await page.getByRole("link", { name: "Settings" }).click();
  await page.waitForURL("**/settings");
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible({ timeout: 20000 });

  await expect(page.getByLabel("Current level")).toContainText("B1");
  await expect(page.getByLabel("Target level")).toContainText("B2");
  await expect(page.getByLabel("Minutes available per day")).toHaveValue("45");
});
