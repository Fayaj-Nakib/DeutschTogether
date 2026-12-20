import { test, expect } from "@playwright/test";
import {
  signUpAndOnboard,
  freshEmail,
  openNavIfMobile,
  promoteToAdminByEmail,
  adminTestClient,
  getLatestEmailLink,
} from "./helpers";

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
  // Module titles no longer carry a "Week N:" prefix (see
  // docs/SECURITY.md's "de-emphasizing calendar-week framing" section) --
  // week 7's topic title identifies this row instead.
  const week7Row = page.locator("div.rounded-md.border.p-2", { hasText: "Directions and city navigation" });
  const CYCLE = ["planned", "draft", "published"];
  // The module's own status button is the first button in the row, before
  // any of its lessons' own status buttons. Since the lesson-granularity
  // split (see docs/SECURITY.md's "Lesson granularity" section) this
  // module now has two lessons, each independently "published" -- so
  // asserting on text found *anywhere* in the row is no longer unique
  // (both lessons' badges can read "published" at once). Assert on the
  // module's own status button directly instead.
  const statusButton = week7Row.getByRole("button").first();
  const current = (await statusButton.textContent()).trim();
  const next = CYCLE[(CYCLE.indexOf(current) + 1) % CYCLE.length];
  await statusButton.click();
  await expect(statusButton.getByText(next, { exact: true })).toBeVisible();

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

test("an admin can invite a new learner through the UI, and the real invitation email lets them set a password and log in", async ({
  page,
  browser,
}) => {
  // This test chains a full signup (first-visit route compiles in dev
  // mode), a promotion, two page reloads, a real email round-trip through
  // the local Mailpit catcher, and a second browser context -- legitimately
  // more real work than the 30s default budgets for, especially under
  // load. See the equivalent note in settings-account.spec.js for the same
  // category of fix.
  test.setTimeout(90000);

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
  // Sending now does a real round trip through the send-beta-invitation
  // Edge Function (admin API call + SMTP send attempt), which is
  // meaningfully slower than the old allow-list-only RPC this replaced,
  // especially on a cold Edge Function isolate -- the default 5s
  // assertion timeout isn't enough here.
  // Exact match: the success toast also contains this text, but isn't an
  // exact match for just the email on its own.
  await expect(page.getByText(invitedEmail, { exact: true })).toBeVisible({ timeout: 20000 });
  // send-beta-invitation (00032) creates the auth.users account at send
  // time via Supabase's inviteUserByEmail, before the learner has clicked
  // anything -- so the allow-list status is already "accepted" right away,
  // not "pending" (unlike the old allow-list-only inviteToBeta() flow this
  // replaced). The separate "email sent" badge is the one that reflects
  // whether delivery itself succeeded.
  await expect(page.getByText("accepted", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("email sent", { exact: true }).first()).toBeVisible();

  // Follow the real invitation email -- captured locally by Mailpit, never
  // a real external send -- the same way the invited learner actually
  // would: click its link, land on /reset-password already signed in, and
  // set a password, rather than going through /signup (which would now
  // fail with "already registered", since the account already exists).
  const inviteLink = await getLatestEmailLink(invitedEmail, /http:\/\/localhost:\d+\/reset-password[^\s"'<]*/);

  const context = await browser.newContext();
  const invitedPage = await context.newPage();
  await invitedPage.goto(inviteLink);
  await expect(invitedPage.getByText("Set a new password")).toBeVisible({ timeout: 10000 });
  await invitedPage.getByLabel("New password", { exact: true }).fill("Test-password-123!");
  await invitedPage.getByLabel("Confirm new password").fill("Test-password-123!");
  await invitedPage.getByRole("button", { name: "Set new password" }).click();
  await invitedPage.waitForURL("**/login", { timeout: 15000 });

  await invitedPage.getByLabel("Email").fill(invitedEmail);
  await invitedPage.getByLabel("Password").fill("Test-password-123!");
  await invitedPage.getByRole("button", { name: "Log in" }).click();
  await invitedPage.waitForURL(/\/(dashboard|onboarding)/, { timeout: 15000 });
  await context.close();
});
