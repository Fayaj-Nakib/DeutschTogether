import { test, expect } from "@playwright/test";
import { signUpAndOnboard, freshEmail, openNavIfMobile, promoteToAdminByEmail, adminTestClient } from "./helpers";

test.skip(!adminTestClient(), "Admin E2E tests need .env.test.local -- copy .env.test.example.");

test("a non-admin is redirected away from the admin page", async ({ page }) => {
  const email = freshEmail("nonadmin");
  await signUpAndOnboard(page, { displayName: "Regular Learner", email });

  await page.goto("/admin");
  await page.waitForURL("**/dashboard");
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
