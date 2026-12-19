import { test, expect } from "@playwright/test";
import { signUpAndOnboard, freshEmail, getLatestEmailLink } from "./helpers";

test("forgot password -> email link -> set new password -> can log in with it", async ({ page }) => {
  const email = freshEmail("reset");
  const oldPassword = "Test-password-123!";
  const newPassword = "Brand-new-password-456!";

  await signUpAndOnboard(page, { displayName: "Reset Tester", email, password: oldPassword });

  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByText("Check your email")).toBeVisible();

  const resetLink = await getLatestEmailLink(email, /http:\/\/localhost:\d+\/reset-password[^\s"'<]*/);
  await page.goto(resetLink);

  await expect(page.getByText("Set a new password")).toBeVisible({ timeout: 10000 });
  await page.getByLabel("New password", { exact: true }).fill(newPassword);
  await page.getByLabel("Confirm new password").fill(newPassword);
  await page.getByRole("button", { name: "Set new password" }).click();

  await page.waitForURL("**/login");

  // The old password must no longer work, and the new one must.
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(oldPassword);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByText("Incorrect email or password.")).toBeVisible();

  await page.getByLabel("Password").fill(newPassword);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL("**/dashboard");
});

test("an expired or missing reset link shows an explicit error, not a blank form", async ({ page }) => {
  await page.goto("/reset-password");
  await expect(page.getByText("This link is invalid or has expired")).toBeVisible({ timeout: 10000 });
});
