import { test, expect } from "@playwright/test";
import { signUpAndOnboard, freshEmail } from "./helpers";
import { completeSayingHelloLessonCorrectly } from "./lesson-flows.js";

// Hosted-beta findings covered here: (1) lesson completion used to be a
// toast with no persisted-result view -- now it's a dedicated
// lesson-results screen that only appears once the mastery RPC's result
// has actually been read back from the database; (2) reopening a completed
// lesson must never silently reset it to in_progress; (3) "Retry lesson"
// must remount fresh exercises rather than reusing stale submitted state.
test("finishing a lesson shows a persisted results view, survives a reload, and can be retried", async ({ page }) => {
  const email = freshEmail("mastery");
  await signUpAndOnboard(page, { displayName: "Mastery Tester", email });

  await page.getByRole("link", { name: "Start lesson" }).click();
  await page.waitForURL("**/learn?lesson=*");
  const lessonUrl = page.url();

  await completeSayingHelloLessonCorrectly(page);

  await page.getByRole("button", { name: "Finish lesson" }).click();

  // Never a bare toast: a real results view, with the DB-confirmed mastery
  // outcome, not a client-asserted one.
  await expect(page.getByText("Mastered", { exact: true })).toBeVisible();
  await expect(page.getByText(/Objective score: 100%/)).toBeVisible();
  await expect(page.getByText(/9\/9 activities completed/)).toBeVisible();

  // Reopening the same lesson (a hard reload, the real regression scenario)
  // must keep showing the results view, not reset to in_progress/exercises.
  await page.reload();
  await page.waitForURL(lessonUrl);
  await expect(page.getByText("Mastered", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Retry lesson" })).toBeVisible();

  // Retrying remounts fresh exercises (not stale submitted/feedback state)
  // and can be finished again without disturbing the original completion.
  await page.getByRole("button", { name: "Retry lesson" }).click();
  await expect(page.getByRole("button", { name: "Continue" }).first()).toBeVisible();

  await completeSayingHelloLessonCorrectly(page);
  await page.getByRole("button", { name: "Finish lesson" }).click();
  await expect(page.getByText("Mastered", { exact: true })).toBeVisible();
});

// Separate German-keyboard regression: the special-character row must work
// in a real browser (mouse click), inserting at the cursor, for a
// German-text field a learner actually types into.
test("the German special-character keyboard inserts umlauts into a fill_blank answer in a real browser", async ({ page }) => {
  const email = freshEmail("keyboard");
  await signUpAndOnboard(page, { displayName: "Keyboard Tester", email });

  await page.getByRole("link", { name: "Start lesson" }).click();
  await page.waitForURL("**/learn?lesson=*");

  await page.getByRole("button", { name: "Continue" }).first().click();
  await page.getByRole("button", { name: "Continue" }).first().click();
  await page.getByRole("button", { name: "Got it" }).click();
  await page.getByText("Hallo", { exact: true }).click();
  await page.getByRole("button", { name: "Submit", disabled: false }).click();

  const fillBlank1 = page.locator('[data-slot="card"]', { hasText: "Ich ___ Anna." });
  const input = fillBlank1.getByPlaceholder("Type the missing word");
  await input.click();
  await input.pressSequentially("hei");
  await fillBlank1.getByRole("button", { name: "Insert ß" }).click();
  await input.pressSequentially("e");

  await expect(input).toHaveValue("heiße");
});
