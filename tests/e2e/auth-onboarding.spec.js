import { test, expect } from "@playwright/test";
import { signUpAndOnboard, signUpWithoutOnboarding, freshEmail } from "./helpers";

test("signup -> onboarding -> dashboard shows a real assignment", async ({ page }) => {
  const email = freshEmail("onboard");

  await signUpAndOnboard(page, { displayName: "Playwright Learner", email });

  await expect(page.getByText("Welcome back, Playwright Learner", { exact: false })).toBeVisible();
  // The daily planner should have picked the first published A1 lesson.
  await expect(page.getByText("Today's assignment")).toBeVisible();
  // exact: true -- the card also renders a description sentence ("Spend 30
  // minutes on Saying hello and introducing yourself...") that contains the
  // lesson title as a substring, so the default substring match resolves to
  // both elements and fails Playwright's strict mode. The title itself is
  // still asserted exactly, not loosened to "some matching text exists".
  await expect(page.getByText("Saying hello and introducing yourself", { exact: true })).toBeVisible();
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

test("a confirmed user who never finished onboarding is redirected there instead of reaching the dashboard", async ({ page }) => {
  // Hosted-beta finding: a confirmed, logged-in user could previously land
  // straight on /dashboard with no course and no way to get one. This
  // signs up and deliberately stops right at /onboarding (never clicks
  // "Start learning"), then tries to navigate straight to protected pages
  // and confirms the route guard sends them back to /onboarding every time.
  const email = freshEmail("not-onboarded");
  await signUpWithoutOnboarding(page, { displayName: "Not Onboarded Yet", email });

  await page.goto("/dashboard");
  await page.waitForURL("**/onboarding", { timeout: 15000 });

  await page.goto("/learn");
  await page.waitForURL("**/onboarding", { timeout: 15000 });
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
