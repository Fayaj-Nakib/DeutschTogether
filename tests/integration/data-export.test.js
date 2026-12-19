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
  // eslint-disable-next-line no-console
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
});
