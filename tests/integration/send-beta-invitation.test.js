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
  // eslint-disable-next-line no-console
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

  it("does not re-invite an email that already has an account, and sends no email", async () => {
    const adminUser = await makeAdmin(admin, "Invite Sender 2");
    createdUserIds.push(adminUser.userId);

    const email = `already-registered-${Date.now()}@example.test`;
    invitedEmails.push(email);
    const { error: inviteError } = await admin.from("beta_invitations").insert({ email, status: "accepted" });
    expect(inviteError).toBeNull();

    const { data: sessionData } = await adminUser.client.auth.getSession();
    const { data, error } = await adminUser.client.functions.invoke("send-beta-invitation", {
      body: { email },
      headers: { Authorization: `Bearer ${sessionData.session.access_token}` },
    });

    expect(error).toBeNull();
    expect(data.emailSent).toBe(false);
    expect(data.error).toMatch(/already has an account/i);

    const message = await findMailpitMessage(email);
    expect(message).toBeNull();
  });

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
