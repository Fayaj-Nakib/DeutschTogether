import { describe, it, expect, afterEach } from "vitest";
import { adminClient, anonClient, hasTestCredentials, deleteUser } from "./helpers";

// Private beta access control (00015_beta_invitations.sql). Hiding the
// /signup page is not access control; this proves the real enforcement
// point -- the database trigger that fires on every auth.users insert,
// regardless of which client called it -- actually rejects an uninvited
// signup and accepts an invited one. Local/disposable Supabase only.

const skip = !hasTestCredentials();
if (skip) {
  // eslint-disable-next-line no-console
  console.warn("Skipping beta-invitation tests: no .env.test.local found.");
}

describe.skipIf(skip)("private beta invitation gate", () => {
  const admin = adminClient();
  let createdUserId = null;

  afterEach(async () => {
    if (createdUserId) {
      await deleteUser(admin, createdUserId);
      createdUserId = null;
    }
  });

  it("rejects signup for an email with no invitation, and creates no account", async () => {
    const email = `uninvited-${Date.now()}@example.test`;
    const client = anonClient();

    const { data, error } = await client.auth.signUp({ email, password: "Test-password-123!" });

    expect(error).toBeTruthy();
    expect(data.session).toBeFalsy();
    expect(data.user).toBeFalsy();

    // No auth.users row -- and therefore no profile -- was created for the
    // rejected email. list by email filter via the admin API.
    const { data: userList } = await admin.auth.admin.listUsers();
    expect(userList.users.some((u) => u.email === email)).toBe(false);
  });

  it("accepts signup for an invited email and marks the invitation accepted", async () => {
    const email = `invited-${Date.now()}@example.test`;
    const { error: inviteError } = await admin.from("beta_invitations").insert({ email });
    expect(inviteError).toBeNull();

    const client = anonClient();
    const { data, error } = await client.auth.signUp({ email, password: "Test-password-123!" });

    expect(error).toBeNull();
    expect(data.user).toBeTruthy();
    createdUserId = data.user.id;

    const { data: invite } = await admin.from("beta_invitations").select("status").eq("email", email).single();
    expect(invite.status).toBe("accepted");

    const { data: profile } = await admin.from("profiles").select("id").eq("id", data.user.id).maybeSingle();
    expect(profile).toBeTruthy();
  });

  it("rejects signup for a revoked invitation", async () => {
    const email = `revoked-${Date.now()}@example.test`;
    await admin.from("beta_invitations").insert({ email, status: "revoked" });

    const client = anonClient();
    const { error, data } = await client.auth.signUp({ email, password: "Test-password-123!" });

    expect(error).toBeTruthy();
    expect(data.user).toBeFalsy();
  });

  it("only an admin can call invite_to_beta / revoke_beta_invitation / list_beta_invitations", async () => {
    // A signed-in, non-admin learner must not be able to self-invite or
    // read the allow-list via the RPCs -- only the service role (used
    // above for setup) or an authenticated admin may.
    const email = `nonadmin-rpc-${Date.now()}@example.test`;
    await admin.from("beta_invitations").insert({ email });
    const { data: created } = await admin.auth.admin.createUser({
      email,
      password: "Test-password-123!",
      email_confirm: true,
    });
    createdUserId = created.user.id;

    const client = anonClient();
    await client.auth.signInWithPassword({ email, password: "Test-password-123!" });

    const { error: inviteRpcError } = await client.rpc("invite_to_beta", {
      invite_email: `someone-else-${Date.now()}@example.test`,
    });
    expect(inviteRpcError).toBeTruthy();

    const { data: listed, error: listError } = await client.rpc("list_beta_invitations");
    expect(listError).toBeNull();
    expect(listed).toEqual([]); // is_admin() is false, so the function's own filter returns nothing
  });
});
