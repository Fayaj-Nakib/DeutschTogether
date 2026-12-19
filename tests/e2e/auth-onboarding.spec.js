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
