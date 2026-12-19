import { test, expect } from "@playwright/test";
import { signUpAndOnboard, freshEmail, openNavIfMobile } from "./helpers";

test("completing a lesson's vocabulary exercise queues flashcards for review", async ({ page }) => {
  const email = freshEmail("lesson");
  await signUpAndOnboard(page, { displayName: "Lesson Tester", email });

  await page.getByRole("link", { name: "Start lesson" }).click();
  await page.waitForURL("**/learn?lesson=*");

  await expect(page.getByRole("heading", { name: "Saying hello and introducing yourself" })).toBeVisible();

  // First two exercises are the teach/demonstrate explanation cards.
  await page.getByRole("button", { name: "Continue" }).first().click();
  await page.getByRole("button", { name: "Continue" }).first().click();

  // Third exercise on this lesson is the vocabulary flashcard_set introduction.
  await page.getByRole("button", { name: "Got it" }).click();
  await expect(page.getByText("Saved. Compare your answer with the reference below.")).toBeVisible();

  // Flashcards should now be due for review.
  await openNavIfMobile(page);
  await page.getByRole("link", { name: "Practice" }).click();
  await page.waitForURL("**/practice");
  await expect(page.getByText(/remaining/)).toBeVisible();

  // Flip the first card and rate it; the queue should shrink.
  await page.getByText("Tap to reveal meaning").click();
  await expect(page.getByRole("button", { name: "Good" })).toBeVisible();
  await page.getByRole("button", { name: "Good" }).click();
});

test("answering a multiple-choice grammar exercise gives immediate feedback", async ({ page }) => {
  const email = freshEmail("mcq");
  await signUpAndOnboard(page, { displayName: "MCQ Tester", email });

  await page.getByRole("link", { name: "Start lesson" }).click();
  await page.waitForURL("**/learn?lesson=*");

  // Skip past the teach/demonstrate explanation cards and the flashcard intro exercise.
  await page.getByRole("button", { name: "Continue" }).first().click();
  await page.getByRole("button", { name: "Continue" }).first().click();
  await page.getByRole("button", { name: "Got it" }).click();

  await expect(page.getByText('Wie sagt man "Hello" (informal) auf Deutsch?')).toBeVisible();
  await page.getByText("Hallo", { exact: true }).click();
  await page.getByRole("button", { name: "Submit", disabled: false }).click();

  await expect(page.getByText("Correct!")).toBeVisible();
});
