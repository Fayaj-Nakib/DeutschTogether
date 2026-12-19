import { test, expect } from "@playwright/test";
import { signUpAndOnboard, freshEmail } from "./helpers";

test("signup -> onboarding -> dashboard shows a real assignment", async ({ page }) => {
  const email = freshEmail("onboard");

  await signUpAndOnboard(page, { displayName: "Playwright Learner", email });

  await expect(page.getByText("Welcome back, Playwright Learner", { exact: false })).toBeVisible();
  // The daily planner should have picked the first published A1 lesson.
  await expect(page.getByText("Today's assignment")).toBeVisible();
  await expect(page.getByText("Saying hello and introducing yourself")).toBeVisible();
});

test("login with wrong password is rejected", async ({ page }) => {
  const email = freshEmail("badlogin");
  await signUpAndOnboard(page, { displayName: "Wrong Pass User", email });
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("totally-wrong-password");
  await page.getByRole("button", { name: "Log in" }).click();

  await expect(page.getByText("Incorrect email or password.")).toBeVisible();
});

test("signed-out visitor is redirected away from the dashboard", async ({ page }) => {
  await page.goto("/dashboard");
  await page.waitForURL("**/login");
  await expect(page.getByText("Log in to continue your German practice.")).toBeVisible();
});

test("signup for an email with no beta invitation is rejected, not silently hidden", async ({ page }) => {
  // Deliberately does NOT call inviteToBeta() first -- this is the direct
  // UI path a real uninvited visitor would hit, proving rejection happens
  // at the database, not just by the signup link being hard to find.
  const email = freshEmail("uninvited");
  await page.goto("/signup");
  await page.getByLabel("Display name").fill("Uninvited Visitor");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("Test-password-123!");
  await page.getByLabel("Confirm password").fill("Test-password-123!");
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page.getByText("This app is in a private beta.", { exact: false })).toBeVisible();
  // Never left the signup page -- no onboarding/dashboard navigation happened.
  await expect(page).toHaveURL(/\/signup$/);
});
