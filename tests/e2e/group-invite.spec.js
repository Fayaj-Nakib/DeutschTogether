import { test, expect } from "@playwright/test";
import { signUpAndOnboard, freshEmail, openNavIfMobile, adminTestClient } from "./helpers";

test("two users: create a private group, invite, and accept, then schedule and RSVP to a partner session", async ({ browser }) => {
  test.setTimeout(60000);

  const contextA = await browser.newContext();
  const contextB = await browser.newContext();
  const pageA = await contextA.newPage();
  const pageB = await contextB.newPage();

  try {
    await Promise.all([
      signUpAndOnboard(pageA, { displayName: "Group Owner", email: freshEmail("owner") }),
      signUpAndOnboard(pageB, { displayName: "Group Friend", email: freshEmail("friend") }),
    ]);

    await openNavIfMobile(pageA);
    await pageA.getByRole("link", { name: "Study Groups" }).click();
    await pageA.waitForURL("**/groups");
    await pageA.getByRole("button", { name: "New group" }).click();
    await pageA.getByLabel("Group name").fill("Playwright Study Group");
    await pageA.getByRole("button", { name: "Create" }).click();
    await pageA.waitForURL("**/groups?group=*");

    await pageA.getByRole("button", { name: "Invite" }).click();
    await pageA.getByRole("button", { name: "Generate invite link" }).click();

    const inviteUrl = await pageA.locator("span.truncate").first().innerText();
    expect(inviteUrl).toContain("/groups?invite=");
    await pageA.getByRole("button", { name: "Close" }).click();

    const path = inviteUrl.replace(/^https?:\/\/[^/]+/, "");
    await pageB.goto(path);
    await expect(pageB.getByText('Join "Playwright Study Group"?')).toBeVisible();
    await pageB.getByRole("button", { name: "Accept" }).click();
    await pageB.waitForURL("**/groups?group=*");

    await expect(pageB.getByRole("heading", { name: "Playwright Study Group" })).toBeVisible();
    await expect(pageB.getByText("Group Owner")).toBeVisible();

    // Partner session scheduling: the owner schedules a future 45-minute
    // session; both members should see it and be able to RSVP
    // independently.
    await pageA.getByRole("button", { name: "Schedule" }).click();
    const future = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    const localDatetime = new Date(future.getTime() - future.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    const topic = `Greetings practice ${Date.now()}`;
    await pageA.getByLabel("Date & time").fill(localDatetime);
    await pageA.getByLabel("Topic (optional)").fill(topic);
    await pageA.getByRole("dialog").getByRole("button", { name: "Schedule" }).click();

    await expect(pageA.getByText(topic)).toBeVisible();
    await pageA.getByRole("button", { name: "Going" }).click();

    await pageB.reload();
    await expect(pageB.getByText(topic)).toBeVisible();
    await pageB.getByRole("button", { name: "Can't make it" }).click();

    // Verify the RSVPs actually persisted server-side for the right user,
    // not just that clicking the button didn't error. rsvp() (groups/page.js)
    // has no success toast or other UI signal to wait on -- it just awaits
    // setRsvp() and calls onChange() -- so this polls the DB directly
    // instead of asserting once immediately after the click, which raced
    // against each click's own async write under heavy system load (both
    // writes are real and do complete; they just hadn't always committed
    // yet at the instant a single immediate read ran).
    const admin = adminTestClient();
    if (admin) {
      await expect
        .poll(
          async () => {
            const { data: session } = await admin
              .from("practice_sessions")
              .select("id, session_participants(user_id, rsvp_status)")
              .eq("topic", topic)
              .single();
            return Object.values(
              Object.fromEntries(session.session_participants.map((p) => [p.user_id, p.rsvp_status])),
            ).sort();
          },
          { timeout: 20000 },
        )
        .toEqual(["going", "not_going"]);
    }
  } finally {
    await contextA.close();
    await contextB.close();
  }
});
