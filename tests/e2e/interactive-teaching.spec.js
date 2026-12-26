import { test, expect } from "@playwright/test";
import { signUpAndOnboard, freshEmail, adminTestClient } from "./helpers";
import { fakeSpeech } from "./fake-speech";

const tile = (page, char) => page.getByRole("button", { name: `Letter ${char}. Play German pronunciation` });
const spoken = (page) => page.evaluate(() => window.__spoken.map((s) => s.text));

async function openAlphabetLesson(page) {
  await page.getByRole("link", { name: "Start lesson" }).click();
  await page.waitForURL("**/learn?lesson=*");
  await expect(page.getByRole("heading", { name: "The German Alphabet and Spelling Your Name" })).toBeVisible();
}

test("alphabet matrix: 30 tiles, German letter names, highlighting, Play all/Stop, keyboard, no progress writes", async ({ page }, testInfo) => {
  test.setTimeout(120000);
  await page.addInitScript(fakeSpeech);
  const attemptWrites = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().includes("/rest/v1/exercise_attempts")) attemptWrites.push(r.url());
  });
  await signUpAndOnboard(page, { displayName: "Alphabet Tester", email: freshEmail("alphabet") });
  await openAlphabetLesson(page);

  const matrix = page.getByTestId("alphabet-matrix");
  await expect(matrix.locator("ul > li button")).toHaveCount(30);
  await expect(matrix.locator("ul > li button")).toHaveText([..."ABCDEFGHIJKLMNOPQRSTUVWXYZ", "Ä", "Ö", "Ü", "ß"]);
  await expect(tile(page, "A")).toBeEnabled();
  await page.screenshot({ path: testInfo.outputPath("alphabet-matrix.png"), fullPage: true });

  await tile(page, "C").click();
  await expect(tile(page, "C")).toHaveAttribute("data-active", "true");
  await expect(tile(page, "C")).not.toHaveAttribute("data-active", "true", { timeout: 3000 });

  // Rapid clicks: each interrupts the last; only one tile is ever active.
  for (const c of ["G", "J", "W", "ß"]) await tile(page, c).click();
  await expect(matrix.locator('[data-active="true"]')).toHaveCount(1);
  await expect(tile(page, "ß")).toHaveAttribute("data-active", "true");

  // Keyboard activation.
  await tile(page, "V").focus();
  await page.keyboard.press("Enter");
  await tile(page, "Y").focus();
  await page.keyboard.press("Space");
  const said = await spoken(page);
  expect(said).toEqual(["Ze", "Ge", "Jott", "We", "Eszett", "Fau", "Ypsilon"]);
  const meta = await page.evaluate(() => window.__spoken.at(-1));
  expect(meta).toMatchObject({ lang: "de-DE", voice: "Fake Deutsch" });

  // Play all, then Stop.
  await page.getByRole("button", { name: "Play all letters" }).click();
  await expect(tile(page, "A")).toHaveAttribute("data-active", "true");
  await expect(tile(page, "B")).toHaveAttribute("data-active", "true", { timeout: 3000 });
  await page.getByRole("button", { name: "Stop" }).first().click();
  await expect(matrix.locator('[data-active="true"]')).toHaveCount(0);
  const afterStop = (await spoken(page)).length;
  await page.waitForTimeout(1500);
  expect((await spoken(page)).length).toBe(afterStop);

  // Slow speed.
  await page.getByRole("button", { name: "Slow" }).click();
  await tile(page, "H").click();
  expect((await page.evaluate(() => window.__spoken.at(-1))).rate).toBeLessThan(0.7);

  // Listening creates no progress or evidence records.
  expect(attemptWrites).toHaveLength(0);

  // Pause and resume: continue, reload; the matrix stays available and the lesson resumes past it.
  await page.getByRole("button", { name: "Continue" }).first().click();
  await expect(page.getByText("Reviewed. This stays here for you to come back to.").first()).toBeVisible();
  expect(attemptWrites).toHaveLength(1);
  await page.reload();
  await expect(page.getByTestId("alphabet-matrix")).toBeVisible();
  await expect(page.getByText("Reviewed. This stays here for you to come back to.").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue" })).toHaveCount(1); // only the worked example is pending

});

test("alphabet layout: no overflow and 44px tiles at 320/390px, readable in light and dark", async ({ page }, testInfo) => {
  test.setTimeout(120000);
  await page.addInitScript(fakeSpeech);
  await signUpAndOnboard(page, { displayName: "Layout Tester", email: freshEmail("alphabet-layout") });
  await openAlphabetLesson(page);
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.getByTestId("alphabet-matrix")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const boxes = await page.getByTestId("alphabet-matrix").locator("ul > li button").evaluateAll((els) =>
      els.map((e) => e.getBoundingClientRect()).map((r) => ({ w: r.width, h: r.height }))
    );
    expect(boxes).toHaveLength(30);
    for (const b of boxes) {
      expect(b.w).toBeGreaterThanOrEqual(43);
      expect(b.h).toBeGreaterThanOrEqual(44);
    }
    await page.getByTestId("alphabet-matrix").screenshot({ path: testInfo.outputPath(`alphabet-${width}px-light.png`) });
  }
  await page.evaluate(() => localStorage.setItem("theme", "dark"));
  await page.reload();
  await page.setViewportSize({ width: 390, height: 900 });
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.getByTestId("alphabet-matrix").screenshot({ path: testInfo.outputPath("alphabet-390px-dark.png") });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.screenshot({ path: testInfo.outputPath("alphabet-lesson-1280px-dark.png"), fullPage: true });
});

test("alphabet with the browser's real speech engine renders an honest audio state", async ({ page }, testInfo) => {
  test.setTimeout(90000);
  await signUpAndOnboard(page, { displayName: "Real Speech", email: freshEmail("real-speech") });
  await openAlphabetLesson(page);
  await expect(page.getByTestId("alphabet-matrix").locator("ul > li button")).toHaveCount(30);
  // Wait for voice resolution (up to the 2 s timeout in loadGermanVoice).
  await page.waitForTimeout(2500);
  const state = await page.evaluate(() => ({
    voices: window.speechSynthesis?.getVoices().map((v) => v.lang) ?? null,
    note: document.querySelector('[data-testid="speech-status"]')?.textContent ?? null,
    enabled: !document.querySelector('[data-testid="alphabet-matrix"] ul button').disabled,
  }));
  testInfo.annotations.push({ type: "speech-environment", description: JSON.stringify(state) });
  const hasGerman = (state.voices ?? []).some((l) => /^de/i.test(l));
  if (hasGerman) expect(state.note).toBeNull();
  else expect(state.note).not.toBeNull(); // never silent about a missing/unconfirmed German voice
  if (state.enabled) await page.getByRole("button", { name: "Letter A. Play German pronunciation" }).click();
  await page.waitForTimeout(1500);
  await expect(page.getByTestId("alphabet-matrix").locator('[data-active="true"]')).toHaveCount(0, { timeout: 8000 });
});

test("numbers 0-20 grid and dialogue viewer render from curriculum data", async ({ page }, testInfo) => {
  test.setTimeout(90000);
  await page.addInitScript(fakeSpeech);
  await signUpAndOnboard(page, { displayName: "Number Tester", email: freshEmail("numbers") });
  const { data } = await adminTestClient().from("lessons").select("id").eq("title", "Numbers 0-20 and Your Phone Number").single();
  await page.goto(`/learn?lesson=${data.id}`);
  const grid = page.getByTestId("number-grid");
  await expect(grid.locator("ul > li button")).toHaveCount(21);
  await grid.getByRole("button", { name: "17, siebzehn. Play German pronunciation" }).click();
  expect(await spoken(page)).toEqual(["siebzehn"]);
  await page.getByRole("button", { name: "Continue" }).first().click();
  const dialogue = page.getByTestId("dialogue-viewer");
  await expect(dialogue.locator("ol > li")).toHaveCount(5);
  await dialogue.getByRole("button", { name: "Show English translation" }).click();
  await expect(dialogue.getByText("What is your phone number?")).toBeVisible();
  await dialogue.getByRole("button", { name: "Listen: Lena, line 1" }).click();
  expect((await spoken(page)).at(-1)).toBe("Wie ist deine Telefonnummer?");
  await page.setViewportSize({ width: 320, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("numbers-dialogue-320px.png"), fullPage: true });
});

test("diagnostic results explain mistakes, separate self-assessment, recommend lessons and allow a retake", async ({ page }, testInfo) => {
  test.setTimeout(90000);
  await page.addInitScript(fakeSpeech);
  await signUpAndOnboard(page, { displayName: "Review Tester", email: freshEmail("assessment-review") });
  await page.goto("/assessments");
  await page.locator('[data-slot="card"]', { hasText: "Already Know the Basics?" }).getByRole("button").click();
  await page.getByText("doppel-a", { exact: true }).click(); // wrong answer to Q1
  await page.getByText("Could you spell that, please?", { exact: true }).click(); // right answer to Q3
  await expect(page.getByText(/3 questions not answered yet/)).toBeVisible();
  await page.getByRole("button", { name: "Submit assessment" }).click();
  await expect(page.getByTestId("auto-score")).toHaveText("1 of 4 correct · 25%");
  await expect(page.getByText("Automatically graded questions only (2/8 points) · 2 not answered (counted as 0)")).toBeVisible();
  await expect(page.locator('[data-status="incorrect"]')).toContainText('"Ä" is called "ä" or "A-Umlaut"');
  await expect(page.locator('[data-status="incorrect"]')).toContainText("Correct answer: a-Umlaut");
  await expect(page.getByText("Recommended review")).toBeVisible();
  await expect(page.getByRole("link", { name: "The German Alphabet and Spelling Your Name" })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("diagnostic-results.png"), fullPage: true });
  await page.getByRole("button", { name: "Retake" }).click();
  await expect(page.getByRole("button", { name: "Submit assessment" })).toBeVisible();
});
