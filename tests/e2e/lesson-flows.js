/**
 * Shared Playwright walkthroughs for the "Saying hello and introducing
 * yourself" (week 1) lesson, used by both lesson-completion.spec.js and
 * accessibility.spec.js. Kept out of a .spec.js file so importing it never
 * re-registers another file's tests.
 */

import { openNavIfMobile } from "./helpers";

/**
 * Navigates directly to week 1's "Saying hello and introducing yourself"
 * lesson from the curriculum page, rather than relying on "Start lesson"
 * (the daily planner's current top pick) -- since the Unit 0 foundations
 * module (week_number 0) was added, that shortcut now lands on Unit 0's
 * first lesson instead. completeSayingHelloLessonCorrectly below is
 * written against this exact lesson's content, so callers that need it
 * must reach it this way, not via the planner shortcut.
 */
export async function goToSayingHelloLesson(page) {
  await openNavIfMobile(page);
  await page.getByRole("link", { name: "Learn" }).click();
  await page.waitForURL("**/learn");
  await page.getByRole("button", { name: "Saying hello and introducing yourself" }).click();
  await page.waitForURL("**/learn?lesson=*");
}

/**
 * Answers every exercise in that lesson correctly, in order, exactly the
 * way a learner would -- covers every exercise type it has: explanation
 * x2, flashcard_set, multiple_choice, fill_blank x2, sentence_order,
 * reading_comprehension, listening_comprehension, writing_prompt,
 * speaking_prompt.
 */
export async function completeSayingHelloLessonCorrectly(page) {
  // Teach / demonstrate explanation cards.
  await page.getByRole("button", { name: "Continue" }).first().click();
  await page.getByRole("button", { name: "Continue" }).first().click();

  // Vocabulary flashcard_set introduction.
  await page.getByRole("button", { name: "Got it" }).click();

  // multiple_choice: "Hallo" is correct.
  await page.getByText("Hallo", { exact: true }).click();
  await page.getByRole("button", { name: "Submit", disabled: false }).click();

  // fill_blank: "Ich ___ Anna." -> heiße
  const fillBlank1 = page.locator('[data-slot="card"]', { hasText: "Ich ___ Anna." });
  await fillBlank1.getByPlaceholder("Type the missing word").fill("heiße");
  await page.getByRole("button", { name: "Submit", disabled: false }).click();

  // fill_blank: "Wie ___ dein Name?" -> ist
  const fillBlank2 = page.locator('[data-slot="card"]', { hasText: "Wie ___ dein Name?" });
  await fillBlank2.getByPlaceholder("Type the missing word").fill("ist");
  await page.getByRole("button", { name: "Submit", disabled: false }).click();

  // sentence_order: "Guten Tag, wie geht es Ihnen?"
  for (const word of ["Guten", "Tag,", "wie", "geht", "es", "Ihnen?"]) {
    await page.getByRole("button", { name: word, exact: true }).click();
  }
  await page.getByRole("button", { name: "Submit", disabled: false }).click();

  // reading_comprehension: three questions, all correct. Scoped to this
  // exercise's own card: every exercise is mounted up front (later ones
  // just dimmed/non-interactive), so option text like "Anna" also exists,
  // unselected, inside the not-yet-reached listening_comprehension card.
  const reading = page.locator('[data-slot="card"]', { hasText: "Wie heißt die erste Person?" });
  await reading.getByText("Anna", { exact: true }).click();
  await reading.getByText("gut", { exact: true }).click();
  await reading.getByText("Tschüss", { exact: true }).click();
  await page.getByRole("button", { name: "Submit", disabled: false }).click();

  // listening_comprehension: two questions, all correct.
  const listening = page.locator('[data-slot="card"]', { hasText: "Wie heißt der Sprecher?" });
  await listening.getByText("Markus", { exact: true }).click();
  await listening.getByText("aus Deutschland", { exact: true }).click();
  await page.getByRole("button", { name: "Submit", disabled: false }).click();

  // writing_prompt: subjective, excluded from the objective score -- any
  // honest attempt satisfies "required activity completed".
  await page.getByPlaceholder("Write your answer in German").fill("Ich heiße Test. Tschüss!");
  await page.getByRole("button", { name: "Compare with reference answer" }).click();
  await page.getByRole("button", { name: "Save" }).click();

  // speaking_prompt: rehearsed alone, same reasoning as writing_prompt.
  await page.getByRole("button", { name: "I rehearsed this alone" }).click();
  await page.getByRole("button", { name: "I practiced it aloud" }).click();
  await page.getByRole("button", { name: "Save" }).click();
}
