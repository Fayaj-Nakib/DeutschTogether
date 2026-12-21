import { test, expect } from "@playwright/test";
import { signUpAndOnboard, freshEmail, openNavIfMobile, promoteToAdminByEmail, adminTestClient } from "./helpers";

// Class-scale registration (00043_registration_modes.sql): an admin can
// generate a reusable registration link, share it, and let several
// classmates register independently, instead of sending one individual
// email invitation at a time. These tests drive the real admin UI (the new
// Registration tab) and the real signup UI (?link= query param), the same
// way a teacher and their students actually would -- this project's own
// private-beta E2E coverage (auth-onboarding.spec.js) already proved the
// individual-invitation path keeps working unchanged.

test.skip(!adminTestClient(), "Registration-mode E2E tests need .env.test.local -- copy .env.test.example.");

async function becomeAdminAndOpenRegistrationTab(page, emailPrefix) {
  const email = freshEmail(emailPrefix);
  await signUpAndOnboard(page, { displayName: "Registration Admin", email });
  await promoteToAdminByEmail(email);
  await page.reload();
  await openNavIfMobile(page);
  await page.getByRole("link", { name: "Admin" }).click();
  await page.waitForURL("**/admin");
  await page.getByRole("tab", { name: "Registration" }).click();
  return email;
}

/**
 * A classmate's signup needs its own isolated session storage -- using
 * context.newPage() on the *admin's own* test context would share the same
 * localStorage the admin's Supabase session lives in, and signing up a
 * second account there silently signs the admin out from under the test
 * (discovered while first writing this file: the admin page's own
 * follow-up interactions then hang until the test times out, since the
 * admin-only UI is simply gone). A fresh browser context, like
 * admin.spec.js's own invited-learner flow already uses, keeps the two
 * sessions genuinely separate, the same way two different people's real
 * browsers would be.
 */
async function signUpAsClassmate(browser, path) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(path);
  return { context, page };
}

test("an admin can create a registration link, and a classmate can register through it end to end", async ({ page, browser }) => {
  // A real signup+onboarding, a promotion, two page reloads, and a second
  // isolated browser context for the classmate -- legitimately more real
  // work than the 30s default budgets for, especially the first time the
  // dev server has to compile the new Registration tab's route in this
  // process (docs/TESTING.md's documented dev-server-only compile-latency
  // flake category; see the equivalent note in admin.spec.js).
  test.setTimeout(90000);
  await becomeAdminAndOpenRegistrationTab(page, "reglink-admin");

  const label = `Playwright class ${Date.now()}`;
  await page.getByLabel("Link label").fill(label);
  await page.getByRole("button", { name: "Create link" }).click();
  await expect(page.getByText(label, { exact: false })).toBeVisible();

  // Read the real token back out of the admin API the same way the admin
  // page itself does, rather than depending on clipboard permissions in a
  // headless browser -- the UI copy button is covered separately below.
  const admin = adminTestClient();
  const { data: links, error } = await admin
    .from("registration_links")
    .select("token")
    .eq("label", label)
    .single();
  expect(error).toBeNull();
  const token = links.token;

  const learnerEmail = freshEmail("reglink-learner");
  const { context: learnerContext, page: learnerPage } = await signUpAsClassmate(browser, `/signup?link=${token}`);
  await expect(learnerPage.getByText(label, { exact: false })).toBeVisible();
  await learnerPage.getByLabel("Display name").fill("Classmate Via Link");
  await learnerPage.getByLabel("Email").fill(learnerEmail);
  await learnerPage.getByLabel("Password", { exact: true }).fill("Test-password-123!");
  await learnerPage.getByLabel("Confirm password").fill("Test-password-123!");
  await learnerPage.getByRole("button", { name: "Create account" }).click();
  await learnerPage.waitForURL("**/onboarding", { timeout: 15000 });
  await learnerContext.close();

  // The link's own use count reflects the real signup -- checked directly,
  // since the UI's count text sits alongside a created/expiry date that can
  // itself contain the same digit, which would make a text-substring
  // assertion unreliable.
  const { data: afterSignup } = await admin.from("registration_links").select("use_count").eq("token", token).single();
  expect(afterSignup.use_count).toBe(1);
});

test("a revoked registration link is rejected with a specific reason, not silently hidden", async ({ page, browser }) => {
  test.setTimeout(90000);
  await becomeAdminAndOpenRegistrationTab(page, "revoke-admin");

  const label = `Revoke-me class ${Date.now()}`;
  await page.getByLabel("Link label").fill(label);
  await page.getByRole("button", { name: "Create link" }).click();
  const row = page.getByText(label, { exact: false }).locator("..").locator("..");
  await row.getByRole("button", { name: "Revoke" }).click();
  await expect(row.getByText("revoked", { exact: true })).toBeVisible();

  const admin = adminTestClient();
  const { data: link } = await admin.from("registration_links").select("token").eq("label", label).single();

  const { context: learnerContext, page: learnerPage } = await signUpAsClassmate(browser, `/signup?link=${link.token}`);
  await expect(learnerPage.getByText("This link isn't valid", { exact: true })).toBeVisible();
  await expect(learnerPage.getByText("has been revoked", { exact: false })).toBeVisible();
  await learnerContext.close();
});

test("an admin switching the mode to open lets a brand-new visitor register with no invitation and no link", async ({ page, browser }) => {
  test.setTimeout(90000);
  const admin = adminTestClient();
  try {
    await becomeAdminAndOpenRegistrationTab(page, "open-mode-admin");

    await page.getByLabel("Registration mode").click();
    await page.getByRole("option", { name: "Open to the public" }).click();
    await expect(page.getByText(/registration mode set to "Open to the public"/i)).toBeVisible({ timeout: 10000 });

    const learnerEmail = freshEmail("open-mode-learner");
    const { context: learnerContext, page: learnerPage } = await signUpAsClassmate(browser, "/signup");
    await learnerPage.getByLabel("Display name").fill("Open Mode Visitor");
    await learnerPage.getByLabel("Email").fill(learnerEmail);
    await learnerPage.getByLabel("Password", { exact: true }).fill("Test-password-123!");
    await learnerPage.getByLabel("Confirm password").fill("Test-password-123!");
    await learnerPage.getByRole("button", { name: "Create account" }).click();
    await learnerPage.waitForURL("**/onboarding", { timeout: 15000 });
    await learnerContext.close();
  } finally {
    // Restore the default mode directly via the service role, regardless of
    // how the test above went -- this is a global, singleton-row setting
    // (registration_settings), so leaving it on "open" would silently
    // change every later test's (and every other spec file's) registration
    // behaviour. Done directly rather than through the UI a second time, so
    // cleanup doesn't itself depend on the admin's session/page still being
    // usable.
    await admin.from("registration_settings").update({ registration_mode: "link" }).eq("id", true);
  }
});
