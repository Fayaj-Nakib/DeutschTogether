import { test, expect } from "@playwright/test";
import { signUpAndOnboard, freshEmail, openNavIfMobile } from "./helpers";

// Verifies the full assessment workflow actually works end-to-end: the
// weighted scoring from the PRD, auto-grading for objective questions, and
// self-assessment for subjective ones, culminating in a real persisted
// score shown both on the assessment page and on Progress.
test("taking the Units 1-4 checkpoint assessment auto-grades objective answers and records a score", async ({ page }) => {
  const email = freshEmail("assess");
  await signUpAndOnboard(page, { displayName: "Assessment Tester", email });

  await openNavIfMobile(page);
  await page.getByRole("link", { name: "Assessments" }).click();
  await page.waitForURL("**/assessments");

  // A "Practice" assessment also exists now (see migration 00022 /
  // seed.sql), scoped separately from this "Checkpoints" one -- scope the
  // click to this specific card so it isn't ambiguous with the practice
  // assessment's own "Start" button.
  const checkpointCard = page.locator('[data-slot="card"]', { hasText: "Units 1-4 Checkpoint" });
  await expect(checkpointCard).toBeVisible();
  await checkpointCard.getByRole("button", { name: "Start" }).click();
  await page.waitForURL("**/assessments?assessment=*");

  // Q1 (multiple_choice, grammar): "Hallo" is correct.
  await expect(page.getByText('Wie sagt man "Hello" (informal) auf Deutsch?')).toBeVisible();
  await page.getByText("Hallo", { exact: true }).click();

  // Q2 (multiple_choice, vocabulary): "to come from" is correct.
  await page.getByText("to come from", { exact: true }).click();

  // Q3 (fill_blank, grammar, auto-graded free text): "bin" is correct.
  // The prompt reads "Ergänze: ..." since the 00050 wording correction.
  await page.getByLabel(/Your answer: Ergänze/).fill("bin");

  // Q4 (multiple_choice, reading): "Kaffee" is correct.
  await page.getByText("Kaffee", { exact: true }).click();

  // Q5 (writing, self-assessed).
  await page.getByLabel(/Your answer: Schreib 2-3 Sätze/).fill("Ich heiße Tester. Ich komme aus Bangladesch.");
  await page.getByLabel(/Self-score out of 10/).fill("10");

  // Q6 (speaking, self-assessed).
  await page.getByLabel(/Your answer: Sprich 30 Sekunden/).fill("Ich möchte einen Kaffee und ein Brot, bitte.");
  await page.getByLabel(/Self-score out of 15/).fill("15");

  await page.getByRole("button", { name: "Submit assessment" }).click();

  await expect(page.getByText("Result", { exact: true })).toBeVisible();
  // Auto-graded and self-assessed points are reported separately; the
  // percentage covers only automatically graded questions.
  await expect(page.getByTestId("auto-score")).toHaveText("4 of 4 correct · 100%");
  await expect(page.getByText(/Self-assessed speaking\/writing: 25\/25 \(your own rating\)/)).toBeVisible();

  // Progress page should reflect the graded attempt, not just the live
  // assessment screen -- this is the "progress calculation" the audit
  // asked to verify, not just the immediate UI state.
  await openNavIfMobile(page);
  await page.getByRole("link", { name: "Progress" }).click();
  await page.waitForURL("**/progress");
  await expect(page.getByText("Units 1-4 Checkpoint", { exact: false })).toBeVisible();
  // 00051: totals are computed by the database, and the automatically graded part
  // is shown separately from self-ratings.
  await expect(page.getByText("Auto-graded 10/10 · 35/35 points incl. self-ratings")).toBeVisible();
});
