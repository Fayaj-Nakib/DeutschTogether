import { test, expect } from "@playwright/test";
import {
  signUpWithoutOnboarding,
  markOnboardingCompletedWithoutEnrolling,
  freshEmail,
  waitForAppShell,
  openNavIfMobile,
} from "./helpers";

// Hosted-beta finding: the Learn page offered no direct enrollment option --
// a learner who completed onboarding but somehow ended up with no course
// (or who later wants a different one) had no way to self-serve one. This
// signs up, completes email confirmation via the UI, but has the service
// role mark onboarding complete *without* creating an enrollment (the one
// state the UI itself can't easily produce, since its own onboarding form
// always auto-enrolls), then logs in and exercises the Learn page's own
// course-selection UI end to end.
test("a learner with no course can enroll directly from the Learn page", async ({ page }) => {
  const email = freshEmail("enroll");
  const password = "Test-password-123!";
  await signUpWithoutOnboarding(page, { displayName: "Enroll Tester", email, password });
  await markOnboardingCompletedWithoutEnrolling(email);

  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL("**/dashboard", { timeout: 15000 });
  await waitForAppShell(page);

  await openNavIfMobile(page);
  await page.getByRole("link", { name: "Learn" }).click();
  await page.waitForURL("**/learn");

  await expect(page.getByRole("heading", { name: "Choose a course" })).toBeVisible();
  // exact: true -- the display name "Enroll Tester" makes the account menu
  // button's own accessible name a substring match for "Enroll" too.
  await page.getByRole("button", { name: "Enroll", exact: true }).click();

  await expect(page.getByText("A1 Foundations", { exact: false })).toBeVisible();
});
