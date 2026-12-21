import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { signUpAndOnboard, freshEmail } from "./helpers";

test("learner interfaces have accessible controls and fit the viewport", async ({ page }) => {
  test.setTimeout(180000);
  await signUpAndOnboard(page, { displayName: "Interface Tester", email: freshEmail("interfaces") });
  for (const route of ["dashboard", "learn", "vocabulary", "grammar", "practice", "assessments", "groups", "resources", "progress", "settings"]) {
    await page.goto(`/${route}`);
    await expect(page.locator("main h1")).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(results.violations, `${route}: ${JSON.stringify(results.violations)}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), route).toBe(true);
  }
});

test("grammar patterns can enter a bounded keyboard-accessible review session", async ({ page }) => {
  await signUpAndOnboard(page, { displayName: "Grammar Tester", email: freshEmail("grammarui") });
  await page.goto("/grammar");
  await page.getByRole("button", { name: "Add to spaced review" }).first().click();
  await expect(page.getByText("Pattern added to your review queue")).toBeVisible();
  await page.goto("/practice?minutes=2");
  await expect(page.getByText("1 remaining")).toBeVisible();
  await page.getByRole("button", { name: "Reveal answer" }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Good", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Reviewed 1 card!" })).toBeVisible();
});

test("public page fits a narrow phone and supports dark mode contrast", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Create your free account" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await page.evaluate(() => document.documentElement.classList.add("dark"));
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(result.violations, JSON.stringify(result.violations)).toEqual([]);
});
