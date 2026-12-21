import { describe, it, expect, afterEach, afterAll } from "vitest";
import { adminClient, anonClient, createSignedInUser, deleteUser, hasTestCredentials } from "./helpers";

// Class-scale registration (00043_registration_modes.sql): a registration
// mode (invite_only / link / open) plus admin-generated registration links
// sit alongside the existing private-beta allow-list (00015) rather than
// replacing it. As with the beta gate, the real enforcement is
// handle_new_user() -- fires on the auth.users insert itself, regardless of
// which client called it -- so these tests drive real signUp() calls, the
// same way beta-invitations.test.js does, rather than asserting on SQL
// alone. Local/disposable Supabase only.

const skip = !hasTestCredentials();
if (skip) {
  console.warn("Skipping registration-mode tests: no .env.test.local found.");
}

async function makeAdmin(admin, displayName) {
  const user = await createSignedInUser(admin, { displayName });
  const { error } = await admin.from("user_roles").upsert({ user_id: user.userId, role: "admin" });
  if (error) throw error;
  return user;
}

async function setMode(admin, mode) {
  const { error } = await admin.from("registration_settings").update({ registration_mode: mode }).eq("id", true);
  if (error) throw error;
}

describe.skipIf(skip)("registration modes and registration links", () => {
  const admin = adminClient();
  const createdUserIds = [];
  const createdLinkTokens = [];

  afterEach(async () => {
    for (const id of createdUserIds.splice(0)) {
      await deleteUser(admin, id);
    }
    for (const token of createdLinkTokens.splice(0)) {
      await admin.from("registration_links").delete().eq("token", token);
    }
  });

  // registration_settings is a global singleton row (one per project), so
  // leave it exactly as every other test file expects to find it: every
  // other integration test's signups go through the allow-list, which
  // works unchanged in any mode, but restoring the default keeps this file
  // from leaking state into a fresh `supabase db reset` baseline.
  afterAll(async () => {
    await setMode(admin, "link");
  });

  it("defaults to link mode and exposes it to anon via get_registration_mode()", async () => {
    await setMode(admin, "link");
    const client = anonClient();
    const { data, error } = await client.rpc("get_registration_mode");
    expect(error).toBeNull();
    expect(data).toBe("link");
  });

  describe("invite_only mode", () => {
    it("rejects a signup with no invitation and no link token", async () => {
      await setMode(admin, "invite_only");
      const email = `invite-only-rejected-${Date.now()}@example.test`;
      const client = anonClient();
      const { data, error } = await client.auth.signUp({ email, password: "Test-password-123!" });
      expect(error).toBeTruthy();
      expect(data.user).toBeFalsy();
    });

    it("still accepts a signup with an allow-list invitation", async () => {
      await setMode(admin, "invite_only");
      const email = `invite-only-accepted-${Date.now()}@example.test`;
      await admin.from("beta_invitations").insert({ email });

      const client = anonClient();
      const { data, error } = await client.auth.signUp({ email, password: "Test-password-123!" });
      expect(error).toBeNull();
      expect(data.user).toBeTruthy();
      createdUserIds.push(data.user.id);
    });
  });

  describe("link mode", () => {
    it("rejects a signup with no link token and no invitation", async () => {
      await setMode(admin, "link");
      const email = `link-mode-no-token-${Date.now()}@example.test`;
      const client = anonClient();
      const { data, error } = await client.auth.signUp({ email, password: "Test-password-123!" });
      expect(error).toBeTruthy();
      expect(data.user).toBeFalsy();
    });

    it("accepts a signup carrying a valid link token and increments its use count", async () => {
      await setMode(admin, "link");
      const owner = await makeAdmin(admin, "Link Owner A");
      createdUserIds.push(owner.userId);

      const { data: link, error: createError } = await owner.client.rpc("create_registration_link", {
        link_label: "Fall class",
        link_expires_at: null,
        link_max_uses: null,
      });
      expect(createError).toBeNull();
      createdLinkTokens.push(link.token);

      const email = `link-mode-valid-${Date.now()}@example.test`;
      const client = anonClient();
      const { data, error } = await client.auth.signUp({
        email,
        password: "Test-password-123!",
        options: { data: { registration_link_token: link.token } },
      });
      expect(error).toBeNull();
      expect(data.user).toBeTruthy();
      createdUserIds.push(data.user.id);

      const { data: refreshed } = await admin.from("registration_links").select("use_count").eq("token", link.token).single();
      expect(refreshed.use_count).toBe(1);
    });

    it("rejects a signup carrying an unknown link token", async () => {
      await setMode(admin, "link");
      const email = `link-mode-unknown-${Date.now()}@example.test`;
      const client = anonClient();
      const { data, error } = await client.auth.signUp({
        email,
        password: "Test-password-123!",
        options: { data: { registration_link_token: "not-a-real-token" } },
      });
      expect(error).toBeTruthy();
      expect(data.user).toBeFalsy();
    });

    it("rejects a signup carrying an expired link token", async () => {
      await setMode(admin, "link");
      const owner = await makeAdmin(admin, "Link Owner B");
      createdUserIds.push(owner.userId);

      const { data: link } = await owner.client.rpc("create_registration_link", {
        link_label: "Expired class",
        link_expires_at: new Date(Date.now() - 60_000).toISOString(),
        link_max_uses: null,
      });
      createdLinkTokens.push(link.token);

      const email = `link-mode-expired-${Date.now()}@example.test`;
      const client = anonClient();
      const { data, error } = await client.auth.signUp({
        email,
        password: "Test-password-123!",
        options: { data: { registration_link_token: link.token } },
      });
      expect(error).toBeTruthy();
      expect(data.user).toBeFalsy();
    });

    it("rejects a signup carrying a revoked link token", async () => {
      await setMode(admin, "link");
      const owner = await makeAdmin(admin, "Link Owner C");
      createdUserIds.push(owner.userId);

      const { data: link } = await owner.client.rpc("create_registration_link", {
        link_label: "Revoked class",
        link_expires_at: null,
        link_max_uses: null,
      });
      createdLinkTokens.push(link.token);
      await owner.client.rpc("revoke_registration_link", { link_token: link.token });

      const email = `link-mode-revoked-${Date.now()}@example.test`;
      const client = anonClient();
      const { data, error } = await client.auth.signUp({
        email,
        password: "Test-password-123!",
        options: { data: { registration_link_token: link.token } },
      });
      expect(error).toBeTruthy();
      expect(data.user).toBeFalsy();
    });

    it("rejects a signup once the link's max use count is exhausted", async () => {
      await setMode(admin, "link");
      const owner = await makeAdmin(admin, "Link Owner D");
      createdUserIds.push(owner.userId);

      const { data: link } = await owner.client.rpc("create_registration_link", {
        link_label: "One-use class",
        link_expires_at: null,
        link_max_uses: 1,
      });
      createdLinkTokens.push(link.token);

      const firstEmail = `link-mode-exhaust-first-${Date.now()}@example.test`;
      const client1 = anonClient();
      const { data: firstData, error: firstError } = await client1.auth.signUp({
        email: firstEmail,
        password: "Test-password-123!",
        options: { data: { registration_link_token: link.token } },
      });
      expect(firstError).toBeNull();
      createdUserIds.push(firstData.user.id);

      const secondEmail = `link-mode-exhaust-second-${Date.now()}@example.test`;
      const client2 = anonClient();
      const { data: secondData, error: secondError } = await client2.auth.signUp({
        email: secondEmail,
        password: "Test-password-123!",
        options: { data: { registration_link_token: link.token } },
      });
      expect(secondError).toBeTruthy();
      expect(secondData.user).toBeFalsy();
    });

    it("still accepts an allow-listed email with no link token at all", async () => {
      await setMode(admin, "link");
      const email = `link-mode-allowlist-${Date.now()}@example.test`;
      await admin.from("beta_invitations").insert({ email });

      const client = anonClient();
      const { data, error } = await client.auth.signUp({ email, password: "Test-password-123!" });
      expect(error).toBeNull();
      expect(data.user).toBeTruthy();
      createdUserIds.push(data.user.id);
    });
  });

  describe("open mode", () => {
    it("accepts a signup with no invitation and no link token", async () => {
      // Restored immediately after the assertion below, not left for the
      // file's own afterAll -- see the longer explanation on the
      // admin-only-RPCs test further down, which found this the hard way:
      // every other integration test file runs concurrently with this one
      // in its own Vitest worker, and "open" mode bypasses the allow-list
      // gate other files' own signup assertions depend on.
      await setMode(admin, "open");
      try {
        const email = `open-mode-${Date.now()}@example.test`;
        const client = anonClient();
        const { data, error } = await client.auth.signUp({ email, password: "Test-password-123!" });
        expect(error).toBeNull();
        expect(data.user).toBeTruthy();
        createdUserIds.push(data.user.id);
      } finally {
        await setMode(admin, "link");
      }
    });
  });

  describe("validate_registration_link() (anon-callable pre-check)", () => {
    it("reports ok with the label for a valid link", async () => {
      const owner = await makeAdmin(admin, "Validator Owner");
      createdUserIds.push(owner.userId);
      const { data: link } = await owner.client.rpc("create_registration_link", {
        link_label: "Validate me",
        link_expires_at: null,
        link_max_uses: null,
      });
      createdLinkTokens.push(link.token);

      const client = anonClient();
      const { data, error } = await client.rpc("validate_registration_link", { link_token: link.token });
      expect(error).toBeNull();
      expect(data[0]).toMatchObject({ valid: true, reason: "ok", label: "Validate me" });
    });

    it("reports not_found for an unknown token", async () => {
      const client = anonClient();
      const { data, error } = await client.rpc("validate_registration_link", { link_token: "nonexistent-token" });
      expect(error).toBeNull();
      expect(data[0]).toMatchObject({ valid: false, reason: "not_found" });
    });

    it("reports revoked for a revoked token", async () => {
      const owner = await makeAdmin(admin, "Validator Owner 2");
      createdUserIds.push(owner.userId);
      const { data: link } = await owner.client.rpc("create_registration_link", {
        link_label: "Will revoke",
        link_expires_at: null,
        link_max_uses: null,
      });
      createdLinkTokens.push(link.token);
      await owner.client.rpc("revoke_registration_link", { link_token: link.token });

      const client = anonClient();
      const { data, error } = await client.rpc("validate_registration_link", { link_token: link.token });
      expect(error).toBeNull();
      expect(data[0]).toMatchObject({ valid: false, reason: "revoked" });
    });
  });

  describe("admin-only RPCs", () => {
    it("rejects set_registration_mode / create_registration_link / revoke_registration_link / list_registration_links for a non-admin", async () => {
      const learner = await createSignedInUser(admin, { displayName: "Non-admin RPC caller" });
      createdUserIds.push(learner.userId);

      const { error: setModeError } = await learner.client.rpc("set_registration_mode", { new_mode: "open" });
      expect(setModeError).toBeTruthy();

      const { error: createError } = await learner.client.rpc("create_registration_link", {
        link_label: "Should fail",
        link_expires_at: null,
        link_max_uses: null,
      });
      expect(createError).toBeTruthy();

      const { data: listed, error: listError } = await learner.client.rpc("list_registration_links");
      expect(listError).toBeNull();
      expect(listed).toEqual([]); // is_admin() is false, so the function's own filter returns nothing

      const { error: revokeError } = await learner.client.rpc("revoke_registration_link", { link_token: "whatever" });
      expect(revokeError).toBeTruthy();
    });

    it("lets an admin create, list, and revoke a registration link, and change the mode", async () => {
      const owner = await makeAdmin(admin, "Full Flow Admin");
      createdUserIds.push(owner.userId);

      const { data: link, error: createError } = await owner.client.rpc("create_registration_link", {
        link_label: "Full flow class",
        link_expires_at: null,
        link_max_uses: 5,
      });
      expect(createError).toBeNull();
      createdLinkTokens.push(link.token);
      expect(link.use_count).toBe(0);
      expect(link.status).toBe("active");

      const { data: listed, error: listError } = await owner.client.rpc("list_registration_links");
      expect(listError).toBeNull();
      expect(listed.some((l) => l.token === link.token)).toBe(true);

      const { error: revokeError } = await owner.client.rpc("revoke_registration_link", { link_token: link.token });
      expect(revokeError).toBeNull();

      const { data: afterRevoke } = await admin.from("registration_links").select("status").eq("token", link.token).single();
      expect(afterRevoke.status).toBe("revoked");

      // registration_settings is a global singleton row shared with every
      // other integration test file (which Vitest runs concurrently, each
      // in its own worker) -- confirmed by a real, reproduced failure: this
      // test used to leave the live mode on "open" with no code anywhere
      // after it to put it back, which isn't just "until the next test in
      // this file" but until the *next full suite run*, long enough to
      // make beta-invitations.test.js's own uninvited-signup assertion
      // intermittently see the whole gate bypassed. Restoring the default
      // immediately (not relying on the file's own afterAll, which only
      // runs once this whole file is done) keeps this test's blast radius
      // to its own, much shorter execution window.
      const { error: setModeError } = await owner.client.rpc("set_registration_mode", { new_mode: "open" });
      expect(setModeError).toBeNull();
      const { data: mode } = await admin.from("registration_settings").select("registration_mode").eq("id", true).single();
      expect(mode.registration_mode).toBe("open");

      const { error: restoreModeError } = await owner.client.rpc("set_registration_mode", { new_mode: "link" });
      expect(restoreModeError).toBeNull();
    });
  });
});
