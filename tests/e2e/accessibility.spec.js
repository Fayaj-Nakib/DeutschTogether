import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { signUpAndOnboard, freshEmail, inviteToBeta, openNavIfMobile } from "./helpers";
import { completeSayingHelloLessonCorrectly, goToSayingHelloLesson } from "./lesson-flows.js";

// Notifications fade out over a few hundred milliseconds. Mid-fade their text is
// blended with the page, which axe reports as low contrast (seen in the onboarding
// "You're all set!" toast on 26 Dec 2026). Page scans wait until transient toasts
// have left; the toast itself is scanned once in its settled state (graded
// assessment test below), so its real contrast is still covered.
async function waitForToastsToLeave(page) {
  // Sonner pauses a toast's timer while the pointer rests on it (for example right
  // after clicking a button the toast then appears over), so move the pointer away.
  await page.mouse.move(0, 0);
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 10_000 });
}

// Accessibility regression coverage for this milestone's changed surfaces:
// the exercise-runner RadioGroup (brief item 1, "options work using mouse,
// touch and keyboard" + "selected-state visibility") and the new
// GermanCharKeys row (brief item 3). Scans the actual rendered lesson page
// with axe-core rather than asserting individual ARIA attributes by hand.
test("the lesson exercise screen (RadioGroup options + German keyboard) has no serious axe violations", async ({ page }) => {
  const email = freshEmail("a11y");
  await signUpAndOnboard(page, { displayName: "A11y Tester", email });

  await page.getByRole("link", { name: "Start lesson" }).click();
  await page.waitForURL("**/learn?lesson=*");

  // Reach the multiple_choice exercise (a RadioGroup) and the first
  // fill_blank (a GermanCharKeys row) so both are actually mounted and
  // interactive, not just the first explanation card.
  await page.getByRole("button", { name: "Continue" }).first().click();
  await page.getByRole("button", { name: "Continue" }).first().click();
  await page.getByRole("button", { name: "Got it" }).click();
  await waitForToastsToLeave(page);

  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();

  const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious, JSON.stringify(serious, null, 2)).toEqual([]);
});

// The public landing page (learner-experience redesign priority 6) -- the
// very first screen anyone sees, signed out, before any of the authenticated
// surfaces above apply.
test("the landing page has no serious axe violations", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Create your free account" })).toBeVisible();

  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();

  const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious, JSON.stringify(serious, null, 2)).toEqual([]);
});

// The onboarding wizard itself (learner-experience redesign priority 4) --
// scans its first step, which has the most novel controls (the two large
// choice buttons, the conditionally-revealed level select).
test("the onboarding wizard has no serious axe violations", async ({ page }) => {
  const email = freshEmail("a11yonboard");
  await inviteToBeta(email);
  await page.goto("/signup");
  await page.getByLabel("Display name").fill("A11y Onboarding Tester");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("Test-password-123!");
  await page.getByLabel("Confirm password").fill("Test-password-123!");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL("**/onboarding", { timeout: 15000 });
  await expect(page.getByText("Step 1 of 4")).toBeVisible();

  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();

  const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious, JSON.stringify(serious, null, 2)).toEqual([]);
});

// Dashboard (learner-experience redesign priority 3: recommendations,
// resume, competency progress, review priorities) -- its own axe scan,
// since it has no coverage of its own yet and gained new cards/progress
// bars in this pass.
test("the dashboard has no serious axe violations", async ({ page }) => {
  const email = freshEmail("a11ydash");
  await signUpAndOnboard(page, { displayName: "A11y Dashboard Tester", email });
  await page.waitForURL("**/dashboard");
  await expect(page.getByRole("heading", { name: "Welcome, A11y Dashboard Tester" })).toBeVisible();
  await waitForToastsToLeave(page);

  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();

  const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious, JSON.stringify(serious, null, 2)).toEqual([]);
});

// The Learn page's curriculum browser (learner-experience redesign
// priority 1: thematic units, objectives, prerequisites, progression) --
// gained new progress bars, skill/prerequisite text and a "Continue here"
// highlight in this pass.
test("the curriculum browser has no serious axe violations", async ({ page }) => {
  const email = freshEmail("a11ycurric");
  await signUpAndOnboard(page, { displayName: "A11y Curriculum Tester", email });
  await page.goto("/learn");
  await expect(page.getByRole("heading", { name: "A1 Foundations" })).toBeVisible({ timeout: 20000 });

  await waitForToastsToLeave(page);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();

  const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious, JSON.stringify(serious, null, 2)).toEqual([]);
});

// The graded assessment result view (learner-experience redesign priority
// 5: a per-question answer breakdown, new this pass, reusing the same
// Alert/CheckCircle2/XCircle pattern as lesson exercise feedback).
test("the graded assessment result view has no serious axe violations", async ({ page }) => {
  const email = freshEmail("a11yassess");
  await signUpAndOnboard(page, { displayName: "A11y Assessment Tester", email });

  await openNavIfMobile(page);
  await page.getByRole("link", { name: "Assessments" }).click();
  await page.waitForURL("**/assessments");

  const checkpointCard = page.locator('[data-slot="card"]', { hasText: "Units 1-4 Checkpoint" });
  await expect(checkpointCard).toBeVisible();
  await checkpointCard.getByRole("button", { name: "Start" }).click();
  await page.waitForURL("**/assessments?assessment=*");

  await page.getByText("Hallo", { exact: true }).click();
  await page.getByText("to come from", { exact: true }).click();
  await page.getByLabel(/Your answer: Ergänze/).fill("bin");
  await page.getByText("Kaffee", { exact: true }).click();
  await page.getByLabel(/Your answer: Schreib 2-3 Sätze/).fill("Ich heiße Tester.");
  await page.getByLabel(/Self-score out of 10/).fill("10");
  await page.getByLabel(/Your answer: Sprich 30 Sekunden/).fill("Ich möchte einen Kaffee.");
  await page.getByLabel(/Self-score out of 15/).fill("15");
  await page.getByRole("button", { name: "Submit assessment" }).click();
  await expect(page.getByText("Result", { exact: true })).toBeVisible();
  await expect(page.getByText("Answer review")).toBeVisible();

  // The "Assessment submitted" toast, scanned once fully shown (not mid-animation).
  const toast = page.locator("[data-sonner-toast][data-mounted='true']:not([data-removed='true'])").filter({ hasText: "Assessment submitted" });
  await expect(toast).toBeVisible();
  await page.waitForTimeout(500); // enter animation finished
  const toastScan = await new AxeBuilder({ page }).include("[data-sonner-toast]").withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(toastScan.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
  await waitForToastsToLeave(page);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();

  const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious, JSON.stringify(serious, null, 2)).toEqual([]);
});

// Lesson-results view (brief item 6: mastery badge, skill breakdown,
// mistakes, next/retry/review-mistakes/dashboard actions) -- reuses the
// same deterministic, type-by-type walkthrough as lesson-completion.spec.js
// rather than a generic "click anything" loop, so the scan always lands on
// a real, fully-rendered results screen.
test("the lesson-results view (mastery badge, skill breakdown, actions) has no serious axe violations", async ({ page }) => {
  // See the matching comment on lesson-completion.spec.js's retry test:
  // a full 9-exercise walkthrough landing late in a long sequential dev-mode
  // suite run can genuinely take longer than the 30s default under normal
  // dev-server load -- not a hang, confirmed by the page snapshot of a prior
  // timeout showing the lesson-results view fully, correctly rendered.
  test.slow();
  const email = freshEmail("a11yresults");
  await signUpAndOnboard(page, { displayName: "A11y Results Tester", email });

  await goToSayingHelloLesson(page);

  await completeSayingHelloLessonCorrectly(page);
  await page.getByRole("button", { name: "Finish lesson" }).click();
  await expect(page.getByText("Mastered", { exact: true })).toBeVisible();

  await waitForToastsToLeave(page);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();

  const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious, JSON.stringify(serious, null, 2)).toEqual([]);
});
