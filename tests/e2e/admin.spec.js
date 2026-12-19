import { test, expect } from "@playwright/test";
import { signUpAndOnboard, freshEmail, openNavIfMobile, promoteToAdminByEmail, adminTestClient } from "./helpers";

test.skip(!adminTestClient(), "Admin E2E tests need .env.test.local -- copy .env.test.example.");

test("a non-admin is redirected away from the admin page", async ({ page }) => {
  const email = freshEmail("nonadmin");
  await test.step("sign up as a regular (non-admin) learner", async () => {
    await signUpAndOnboard(page, { displayName: "Regular Learner", email });
  });

  await test.step("request /admin directly and expect a redirect to /dashboard", async () => {
    // page.goto (unlike a client-side <Link> navigation) remounts the whole
    // React tree, so AuthProvider has to redo its session+profile+role fetch
    // from scratch before useRequireAuth can even decide to redirect. That's
    // a genuine extra network round trip on top of the one signUpAndOnboard
    // already waited out, so this needs more than the default action
    // timeout under load -- see docs/BETA_READINESS_REPORT.md's
    // test-reliability section for the full root-cause writeup.
    await page.goto("/admin");
    await page.waitForURL("**/dashboard", { timeout: 20000 });
  });
});

test("an admin can view metrics, publish content, and manage resources", async ({ page }) => {
  const email = freshEmail("admintest");
  await signUpAndOnboard(page, { displayName: "Admin Tester", email });
  await promoteToAdminByEmail(email);

  // The role was fetched once at sign-in, before promotion -- reload to
  // pick up the now-admin role, exactly as a real admin's browser would
  // after being promoted by another admin.
  await page.reload();
  await openNavIfMobile(page);
  await page.getByRole("link", { name: "Admin" }).click();
  await page.waitForURL("**/admin");

  // Overview: real aggregate metrics, not fabricated numbers.
  await expect(page.getByText("Total learners")).toBeVisible();

  // Content: the publishing workflow should let an admin cycle a module
  // through planned -> draft -> published -> planned. Reads whatever the
  // current status is rather than assuming "planned", since this test may
  // run more than once against the same shared local database (e.g. once
  // per Playwright project) and must not depend on being first.
  await page.getByRole("tab", { name: "Content" }).click();
  const week7Row = page.locator("div.rounded-md.border.p-2", { hasText: "Week 7:" });
  const CYCLE = ["planned", "draft", "published"];
  const statusButton = week7Row.getByRole("button").first();
  const current = (await statusButton.textContent()).trim();
  const next = CYCLE[(CYCLE.indexOf(current) + 1) % CYCLE.length];
  await statusButton.click();
  await expect(week7Row.getByText(next, { exact: true })).toBeVisible();

  // Resources: create then delete one.
  await page.getByRole("tab", { name: "Resources" }).click();
  await page.getByPlaceholder("Title").fill("Test Resource");
  await page.getByPlaceholder("Provider").fill("Test Provider");
  await page.getByPlaceholder("https://...").fill("https://example.test/resource");
  await page.getByRole("button", { name: "Add resource" }).click();
  await expect(page.getByText("Test Resource", { exact: false })).toBeVisible();

  await page.getByText("Test Resource", { exact: false }).locator("..").getByRole("button").click();
  await expect(page.getByText("Test Resource", { exact: false })).not.toBeVisible();
});

test("an admin can invite a new learner through the UI, who can then sign up", async ({ page, browser }) => {
  // This test chains two full signups (each its own first-visit route
  // compiles in dev mode), a promotion, two page reloads, and a second
  // browser context -- legitimately more real work than the 30s default
  // budgets for, especially under load. See the equivalent note in
  // settings-account.spec.js for the same category of fix.
  test.setTimeout(75000);

  const adminEmail = freshEmail("invite-admin");
  await signUpAndOnboard(page, { displayName: "Invite Admin", email: adminEmail });
  await promoteToAdminByEmail(adminEmail);
  await page.reload();
  await openNavIfMobile(page);
  await page.getByRole("link", { name: "Admin" }).click();
  await page.waitForURL("**/admin");

  const invitedEmail = freshEmail("invited-by-admin");
  await page.getByRole("tab", { name: "Invitations" }).click();
  await page.getByLabel("Invite email").fill(invitedEmail);
  await page.getByRole("button", { name: "Send invitation" }).click();
  // Exact match: the toast ("Invited <email>") also contains this text, but
  // isn't an exact match for just the email on its own.
  await expect(page.getByText(invitedEmail, { exact: true })).toBeVisible();
  await expect(page.getByText("pending", { exact: true }).first()).toBeVisible();

  // The invited email can now sign up for real, in a separate browser
  // context -- a different, uninvited email in the same admin session is
  // already proven rejected by the "private beta" test in
  // auth-onboarding.spec.js.
  const context = await browser.newContext();
  const invitedPage = await context.newPage();
  await invitedPage.goto("/signup");
  await invitedPage.getByLabel("Display name").fill("Invited Learner");
  await invitedPage.getByLabel("Email").fill(invitedEmail);
  await invitedPage.getByLabel("Password", { exact: true }).fill("Test-password-123!");
  await invitedPage.getByLabel("Confirm password").fill("Test-password-123!");
  await invitedPage.getByRole("button", { name: "Create account" }).click();
  await invitedPage.waitForURL("**/onboarding", { timeout: 15000 });
  await context.close();

  await page.reload();
  await openNavIfMobile(page);
  await page.getByRole("link", { name: "Admin" }).click();
  await page.getByRole("tab", { name: "Invitations" }).click();
  await expect(page.getByText(invitedEmail, { exact: true })).toBeVisible();
  await expect(
    page.locator("div", { hasText: invitedEmail }).filter({ hasText: "accepted" }).first()
  ).toBeVisible();
});
