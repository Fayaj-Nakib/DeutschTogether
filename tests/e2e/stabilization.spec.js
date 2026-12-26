import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { signUpAndOnboard, freshEmail, openNavIfMobile } from "./helpers";
import { fakeSpeech } from "./fake-speech";

// Release-stabilization checks (docs/RELEASE_READINESS_2026-12-26.md):
// Content-Security-Policy compatibility, audio stopping on navigation, and
// controls never hidden under fixed navigation or notifications.

const EXPECT_CSP = process.env.E2E_EXPECT_CSP === "1";

async function collectCspViolations(page) {
  await page.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener("securitypolicyviolation", (e) =>
      window.__cspViolations.push(`${e.violatedDirective} ${e.blockedURI}`)
    );
  });
  const consoleViolations = [];
  page.on("console", (msg) => {
    if (/Content Security Policy|Refused to (load|execute|connect|apply)/i.test(msg.text())) consoleViolations.push(msg.text());
  });
  return async () => [...consoleViolations, ...(await page.evaluate(() => window.__cspViolations ?? []))];
}

/** The control's own centre must not be covered by anything else (nav bar, toast, badge). */
async function expectUnobscured(locator, label) {
  await locator.evaluate((el) => el.scrollIntoView({ block: "center" }));
  const hit = await locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return top === el || el.contains(top) ? "ok" : top?.outerHTML.slice(0, 120) ?? "nothing";
  });
  expect(hit, `${label} is covered by: ${hit}`).toBe("ok");
}

test("the app runs under the production Content-Security-Policy without violations", async ({ page }) => {
  test.setTimeout(120000);
  const violations = await collectCspViolations(page);
  const response = await page.goto("/");
  const csp = response.headers()["content-security-policy"];
  if (!csp) {
    expect(EXPECT_CSP, "E2E_EXPECT_CSP=1 but the server sent no CSP (start it with NETLIFY_HEADERS=1)").toBe(false);
    test.skip(true, "Server not started with NETLIFY_HEADERS=1; CSP compatibility not tested in this run");
  }
  expect(csp).toContain("frame-ancestors 'none'");
  expect(response.headers()["x-content-type-options"]).toBe("nosniff");

  await page.addInitScript(fakeSpeech);
  await signUpAndOnboard(page, { displayName: "CSP Tester", email: freshEmail("csp") });
  await page.getByRole("link", { name: "Start lesson" }).click();
  await page.waitForURL("**/learn?lesson=*");
  await page.getByRole("button", { name: "Letter Ä. Play German pronunciation" }).click();
  for (const path of ["/dashboard", "/learn", "/assessments", "/progress", "/vocabulary", "/grammar", "/practice"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
  }
  expect(await violations()).toEqual([]);

  // Control: prove the detector works -- a request to a host outside connect-src
  // must be blocked and reported.
  await page.evaluate(() => fetch("https://example.com/csp-probe").catch(() => {}));
  await expect.poll(async () => (await violations()).join(" ")).toMatch(/connect-src|example\.com/);
});

test("audio stops when the learner leaves the lesson", async ({ page }) => {
  test.setTimeout(90000);
  await page.addInitScript(fakeSpeech);
  await signUpAndOnboard(page, { displayName: "Nav Audio Tester", email: freshEmail("nav-audio") });
  await page.getByRole("link", { name: "Start lesson" }).click();
  await page.waitForURL("**/learn?lesson=*");
  await page.getByRole("button", { name: "Play all letters" }).click();
  await expect.poll(() => page.evaluate(() => window.__spoken.length)).toBeGreaterThan(1);
  const cancelsBefore = await page.evaluate(() => window.__cancelCount || 0);

  // Client-side navigation (no page reload): the fake speech engine survives,
  // so anything still queued would keep being spoken.
  await openNavIfMobile(page);
  await page.getByRole("link", { name: "Progress" }).first().click();
  await page.waitForURL("**/progress");
  const spokenAtExit = await page.evaluate(() => window.__spoken.length);
  expect(await page.evaluate(() => window.__cancelCount || 0)).toBeGreaterThan(cancelsBefore);
  await page.waitForTimeout(2000); // longer than two letters plus the pause between them
  expect(await page.evaluate(() => window.__spoken.length)).toBe(spokenAtExit);
});

test("fixed navigation and notifications never cover lesson or result controls", async ({ page }, testInfo) => {
  test.setTimeout(120000);
  await page.addInitScript(fakeSpeech);
  await signUpAndOnboard(page, { displayName: "Layout Tester", email: freshEmail("obscure") });
  await page.getByRole("link", { name: "Start lesson" }).click();
  await page.waitForURL("**/learn?lesson=*");

  const matrix = page.getByTestId("alphabet-matrix");
  await expectUnobscured(matrix.getByRole("button", { name: "Play all letters" }), "Play all");
  await expectUnobscured(matrix.getByRole("button", { name: "Slow" }), "Slow");
  const tiles = matrix.getByRole("button", { name: /^Letter / });
  await expect(tiles).toHaveCount(30);
  for (let i = 0; i < 30; i += 1) await expectUnobscured(tiles.nth(i), `tile ${i + 1}`);
  await expectUnobscured(page.getByRole("button", { name: "Continue" }).first(), "Continue");

  // At the very bottom of the page the last control must still clear the bottom bar.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.screenshot({ path: testInfo.outputPath("lesson-bottom-viewport.png") }); // viewport, not full page
  const lastButton = page.locator("main button:visible").last();
  const lastHit = await lastButton.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return top === el || el.contains(top);
  });
  expect(lastHit, "the last button on the page sits under fixed navigation").toBe(true);

  // Results screen while the "Assessment submitted" notification is showing.
  await page.goto("/assessments");
  await page.locator('[data-slot="card"]', { hasText: "Already Know the Basics?" }).getByRole("button").click();
  await page.getByRole("button", { name: "Submit assessment" }).click();
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: "Assessment submitted" })).toBeVisible();
  await page.getByRole("button", { name: "Retake" }).evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.screenshot({ path: testInfo.outputPath("results-with-toast-viewport.png") });
  await expectUnobscured(page.getByRole("button", { name: "Retake" }), "Retake (toast visible)");
  for (const link of await page.getByRole("link", { name: /Alphabet|Numbers|Greetings|Sounds/ }).all()) {
    await expectUnobscured(link, `review link ${await link.textContent()}`);
  }
});

// The mobile bottom bar floats over scrolling lesson text. It must stay nearly
// opaque (page text must not compete with its labels) and its labels must keep
// WCAG AA contrast, in both colour schemes. Desktop hides the bar.
for (const scheme of ["light", "dark"]) {
  test(`mobile navigation stays readable over page text (${scheme})`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: scheme });
    await signUpAndOnboard(page, { displayName: "Nav Contrast Tester", email: freshEmail(`nav-${scheme}`) });
    const nav = page.getByRole("navigation", { name: "Primary" }).last();
    test.skip(!(await nav.isVisible()), "bottom navigation is mobile-only");
    await page.getByRole("link", { name: "Start lesson" }).click();
    await page.waitForURL("**/learn?lesson=*");
    await page.evaluate(() => window.scrollTo(0, 400)); // put lesson text behind the bar
    await page.mouse.move(0, 0);
    await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 10000 });

    const alpha = await nav.evaluate((el) => {
      const ctx = document.createElement("canvas").getContext("2d");
      ctx.fillStyle = getComputedStyle(el).backgroundColor;
      ctx.fillRect(0, 0, 1, 1);
      return ctx.getImageData(0, 0, 1, 1).data[3] / 255;
    });
    expect(alpha, "bottom navigation background opacity").toBeGreaterThanOrEqual(0.95);

    const results = await new AxeBuilder({ page })
      .include('nav[aria-label="Primary"]')
      .withTags(["wcag2a", "wcag2aa"])
      .analyze();
    expect(results.violations).toEqual([]);
    await nav.screenshot({ path: testInfo.outputPath(`bottom-nav-${scheme}.png`) });
    await page.screenshot({ path: testInfo.outputPath(`bottom-nav-${scheme}-viewport.png`) });
  });
}
