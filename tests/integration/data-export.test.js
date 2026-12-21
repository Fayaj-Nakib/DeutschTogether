import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { adminClient, createSignedInUser, deleteUser, hasTestCredentials } from "./helpers";
import { exportUserData } from "../../src/lib/queries/account";

// Regression test for a real defect found during the beta-readiness audit:
// exportUserData queried every table's ownership column as `user_id`, but
// `vocabulary` (custom words only) keys ownership by `owner_id`. The query
// failed silently and custom vocabulary never appeared in a user's data
// export. Fixed in src/lib/queries/account.js.

const skip = !hasTestCredentials();
if (skip) {
  console.warn("Skipping data export test: no .env.test.local found.");
}

describe.skipIf(skip)("Data export completeness", () => {
  const admin = adminClient();
  let user;

  beforeAll(async () => {
    user = await createSignedInUser(admin, { displayName: "Export Tester" });
  }, 30000);

  afterAll(async () => {
    if (user) await deleteUser(admin, user.userId);
  });

  it("includes the user's own custom vocabulary in the export", async () => {
    const { data: lang } = await admin.from("languages").select("id").eq("code", "de").single();

    const { error: insertError } = await user.client.from("vocabulary").insert({
      language_id: lang.id,
      german_word: "das Testwort",
      english_meaning: "the test word",
      is_custom: true,
      owner_id: user.userId,
    });
    expect(insertError).toBeNull();

    const result = await exportUserData(user.client, user.userId);

    expect(Array.isArray(result.vocabulary)).toBe(true);
    expect(result.vocabulary.length).toBeGreaterThan(0);
    expect(result.vocabulary.some((v) => v.german_word === "das Testwort")).toBe(true);
  });

  it("includes the user's own profile row, keyed correctly by id not user_id", async () => {
    const result = await exportUserData(user.client, user.userId);
    expect(result.profiles.length).toBe(1);
    expect(result.profiles[0].id).toBe(user.userId);
  });

  it("paginates long histories and exports the new educational records without another user's data", async () => {
    const other = await createSignedInUser(admin);
    try {
      const rows = Array.from({ length: 1001 }, (_, i) => ({
        user_id: user.userId, type: "admin_notice", title: `Export notice ${i}`, body: "Export fixture",
      }));
      const { error } = await admin.from("notifications").insert(rows);
      expect(error).toBeNull();
      const { error: otherError } = await admin.from("notifications").insert({
        user_id: other.userId, type: "admin_notice", title: "Private notice", body: "Must not export",
      });
      expect(otherError).toBeNull();
      const result = await exportUserData(user.client, user.userId);
      expect(result.notifications).toHaveLength(1001);
      expect(result.notifications.every((r) => r.user_id === user.userId)).toBe(true);
      for (const table of ["competency_evidence", "competency_progress", "information_gap_roles", "assessment_answers", "session_feedback"]) {
        expect(Array.isArray(result[table])).toBe(true);
      }
    } finally {
      await deleteUser(admin, other.userId);
    }
  });
});
