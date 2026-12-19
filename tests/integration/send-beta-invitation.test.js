import { describe, it, expect, afterEach } from "vitest";
import { adminClient, anonClient, createSignedInUser, deleteUser, hasTestCredentials } from "./helpers";

// Comprehensive-overhaul brief, section 20: the admin "Send invitation"
// button previously only inserted a beta_invitations allow-list row
// (invite_to_beta(), 00015) -- no email was ever actually sent, despite
// the label. This exercises the real fix: the send-beta-invitation Edge
// Function, which both authorizes the allow-list row AND genuinely
// attempts delivery via Supabase's own inviteUserByEmail (captured
// locally by Mailpit, never a real external send in this suite).

const skip = !hasTestCredentials();
if (skip) {
  console.warn("Skipping send-beta-invitation tests: no .env.test.local found.");
}

const MAILPIT_URL = "http://127.0.0.1:54324";

async function findMailpitMessage(toEmail) {
  const res = await fetch(`${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:${toEmail}`)}`);
  if (!res.ok) return null;
  const body = await res.json();
  return body.messages?.[0] ?? null;
}

async function makeAdmin(admin, displayName) {
  const user = await createSignedInUser(admin, { displayName });
  const { error } = await admin.from("user_roles").upsert({ user_id: user.userId, role: "admin" });
  if (error) throw error;
  return user;
}

describe.skipIf(skip)("send-beta-invitation Edge Function (real email delivery)", () => {
  const admin = adminClient();
  const createdUserIds = [];
  const invitedEmails = [];

  afterEach(async () => {
    for (const email of invitedEmails.splice(0)) {
      await admin.from("beta_invitations").delete().eq("email", email);
    }
    for (const id of createdUserIds.splice(0)) {
      await deleteUser(admin, id);
    }
  });

  it("an admin's invitation is actually emailed (captured by the local mail catcher), not just allow-listed", async () => {
    const adminUser = await makeAdmin(admin, "Invite Sender");
    createdUserIds.push(adminUser.userId);

    const email = `send-invite-${Date.now()}@example.test`;
    invitedEmails.push(email);

    const { data: sessionData } = await adminUser.client.auth.getSession();
    const { data, error } = await adminUser.client.functions.invoke("send-beta-invitation", {
      body: { email, note: "A real learner", redirectTo: "http://localhost:3000/reset-password" },
      headers: { Authorization: `Bearer ${sessionData.session.access_token}` },
    });

    expect(error).toBeNull();
    expect(data.emailSent).toBe(true);
    expect(data.invitation.email_status).toBe("sent");
    expect(data.invitation.email_sent_at).not.toBeNull();
    // inviteUserByEmail creates the auth.users row immediately, which the
    // beta gate (handle_new_user()) accepted because this function
    // authorized the allow-list row first -- so status is already
    // 'accepted' even though the learner hasn't clicked anything yet.
    expect(data.invitation.status).toBe("accepted");

    const { data: created } = await admin.auth.admin.listUsers();
    const createdUser = created.users.find((u) => u.email === email);
    expect(createdUser).toBeTruthy();
    createdUserIds.push(createdUser.id);

    // Regression check: the admin's free-text note ("A real learner" above)
    // must never become the invited learner's profile display name --
    // handle_new_user() should fall back to its own default (the email's
    // local part), exactly as it would for a self-service signup that
    // didn't set a display name either.
    const { data: profile } = await admin.from("profiles").select("display_name").eq("id", createdUser.id).single();
    expect(profile.display_name).toBe(email.split("@")[0]);
    expect(profile.display_name).not.toBe("A real learner");

    const message = await findMailpitMessage(email);
    expect(message).toBeTruthy();
    expect(message.Subject.toLowerCase()).toContain("invited");
  });

  it("a non-admin cannot send an invitation", async () => {
    const learner = await createSignedInUser(admin, { displayName: "Not An Admin" });
    createdUserIds.push(learner.userId);

    const { data: sessionData } = await learner.client.auth.getSession();
    const { error } = await learner.client.functions.invoke("send-beta-invitation", {
      body: { email: `nope-${Date.now()}@example.test` },
      headers: { Authorization: `Bearer ${sessionData.session.access_token}` },
    });

    expect(error).toBeTruthy();
  });

  it("rejects an unauthenticated request", async () => {
    const res = await fetch(`${MAILPIT_URL.replace("54324", "54321")}/functions/v1/send-beta-invitation`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "nobody@example.test" }),
    });
    expect(res.status).toBe(401);
  });

  it("does not re-invite an email with an already-confirmed account, and sends no email", async () => {
    const adminUser = await makeAdmin(admin, "Invite Sender 2");
    createdUserIds.push(adminUser.userId);

    // A genuinely confirmed account -- not merely a beta_invitations row
    // marked "accepted" -- since that's the actual condition that should
    // block a resend (see the unconfirmed-resend case below, which must
    // NOT be blocked the same way).
    const email = `already-registered-${Date.now()}@example.test`;
    invitedEmails.push(email);
    const { error: inviteError } = await admin.from("beta_invitations").insert({ email, status: "accepted" });
    expect(inviteError).toBeNull();
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password: "Test-password-123!",
      email_confirm: true,
    });
    expect(createError).toBeNull();
    createdUserIds.push(created.user.id);

    const { data: sessionData } = await adminUser.client.auth.getSession();
    const { data, error } = await adminUser.client.functions.invoke("send-beta-invitation", {
      body: { email },
      headers: { Authorization: `Bearer ${sessionData.session.access_token}` },
    });

    expect(error).toBeNull();
    expect(data.emailSent).toBe(false);
    expect(data.error).toMatch(/already has a confirmed account/i);

    const message = await findMailpitMessage(email);
    expect(message).toBeNull();
  });

  it("resending to an existing but still-unconfirmed invited account succeeds, and does not revert its status away from accepted", async () => {
    const adminUser = await makeAdmin(admin, "Invite Sender 4");
    createdUserIds.push(adminUser.userId);

    const email = `resend-unconfirmed-${Date.now()}@example.test`;
    invitedEmails.push(email);
    const { data: sessionData } = await adminUser.client.auth.getSession();

    const first = await adminUser.client.functions.invoke("send-beta-invitation", {
      body: { email },
      headers: { Authorization: `Bearer ${sessionData.session.access_token}` },
    });
    expect(first.error).toBeNull();
    expect(first.data.emailSent).toBe(true);
    expect(first.data.invitation.status).toBe("accepted");

    const { data: firstUser } = await admin.auth.admin.listUsers();
    const invitedUser = firstUser.users.find((u) => u.email === email);
    expect(invitedUser).toBeTruthy();
    expect(invitedUser.email_confirmed_at).toBeFalsy();
    createdUserIds.push(invitedUser.id);

    // Wait out the resend cooldown, then resend -- the account still
    // exists but was never confirmed (the learner never clicked
    // anything), so the real Admin API allows this, and it must not
    // downgrade the allow-list's status back to "pending".
    await new Promise((r) => setTimeout(r, 30100));
    const second = await adminUser.client.functions.invoke("send-beta-invitation", {
      body: { email },
      headers: { Authorization: `Bearer ${sessionData.session.access_token}` },
    });
    expect(second.error).toBeNull();
    expect(second.data.emailSent).toBe(true);
    expect(second.data.invitation.status).toBe("accepted");
    expect(second.data.invitation.email_attempts).toBe(2);
  }, 40000);

  it("rejects an invalid email address before touching the allow-list", async () => {
    const adminUser = await makeAdmin(admin, "Invite Sender 3");
    createdUserIds.push(adminUser.userId);

    const { data: sessionData } = await adminUser.client.auth.getSession();
    const { error } = await adminUser.client.functions.invoke("send-beta-invitation", {
      body: { email: "not-an-email" },
      headers: { Authorization: `Bearer ${sessionData.session.access_token}` },
    });

    expect(error).toBeTruthy();
  });
});
