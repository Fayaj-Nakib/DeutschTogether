import { test, expect } from "@playwright/test";
import { signUpAndOnboard, freshEmail, getLatestEmailLink } from "./helpers";

test("forgot password -> email link -> set new password -> can log in with it", async ({ page, browser }) => {
  // Signup+onboard, a password-reset request, polling Mailpit for the
  // email, opening a second fresh browser context, and two logins is
  // legitimately more real work than the 30s default budgets for under
  // load -- same category of fix as admin.spec.js's invitation test.
  test.setTimeout(60000);

  const email = freshEmail("reset");
  const oldPassword = "Test-password-123!";
  const newPassword = "Brand-new-password-456!";

  await signUpAndOnboard(page, { displayName: "Reset Tester", email, password: oldPassword });

  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByText("Check your email")).toBeVisible();

  const resetLink = await getLatestEmailLink(email, /http:\/\/localhost:\d+\/reset-password[^\s"'<]*/);

  // A fresh, signed-out browser context to open the link in -- matching
  // how a real learner would click a password-reset email (not from a
  // tab that's already signed in as them, which is what `page` is here
  // after signUpAndOnboard). Found during the 2026-12-20 invitation-email
  // pass: opening the recovery link in the already-authenticated `page`
  // let some other already-mounted app state win the race and land on
  // /dashboard instead of /reset-password rendering its form.
  const context = await browser.newContext();
  const resetPage = await context.newPage();
  await resetPage.goto(resetLink);

  await expect(resetPage.getByText("Set a new password")).toBeVisible({ timeout: 10000 });
  await resetPage.getByLabel("New password", { exact: true }).fill(newPassword);
  await resetPage.getByLabel("Confirm new password").fill(newPassword);
  await resetPage.getByRole("button", { name: "Set new password" }).click();

  await resetPage.waitForURL("**/login");

  // The old password must no longer work, and the new one must.
  await resetPage.getByLabel("Email").fill(email);
  await resetPage.getByLabel("Password").fill(oldPassword);
  await resetPage.getByRole("button", { name: "Log in" }).click();
  await expect(resetPage.getByText("Incorrect email or password.")).toBeVisible();

  await resetPage.getByLabel("Password").fill(newPassword);
  await resetPage.getByRole("button", { name: "Log in" }).click();
  await resetPage.waitForURL("**/dashboard");
  await context.close();
});

test("an expired or missing reset link shows an explicit error, not a blank form", async ({ page }) => {
  await page.goto("/reset-password");
  await expect(page.getByText("This link is invalid or has expired")).toBeVisible({ timeout: 10000 });
});
