import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { adminClient, createSignedInUser, deleteUser, hasTestCredentials } from "./helpers";
import { startOrResumeAttempt } from "../../src/lib/queries/assessments";

// Regression test for a real defect found during the beta-readiness audit
// via an actual Playwright run (not just code review): two near-
// simultaneous calls to startOrResumeAttempt (React Strict Mode's
// double-effect reproduced this reliably) both saw "no existing attempt"
// and both inserted one, leaving a duplicate phantom in_progress row that
// later broke the assessment page outright (maybeSingle() errors on >1
// row). Fixed with a partial unique index (00014) + a 23505 retry, the
// same pattern already used for daily_assignments in planner.js.

const skip = !hasTestCredentials();
if (skip) {
  // eslint-disable-next-line no-console
  console.warn("Skipping assessment-attempt race test: no .env.test.local found.");
}

describe.skipIf(skip)("startOrResumeAttempt concurrency", () => {
  const admin = adminClient();
  let user;
  let assessmentId;

  beforeAll(async () => {
    user = await createSignedInUser(admin, { displayName: "Race Tester" });
    const { data: assessment } = await admin.from("assessments").select("id").eq("status", "published").limit(1).single();
    assessmentId = assessment.id;
  }, 30000);

  afterAll(async () => {
    if (user) await deleteUser(admin, user.userId);
  });

  it("never creates two in_progress attempts for the same assessment+user under concurrent calls", async () => {
    const [a, b, c] = await Promise.all([
      startOrResumeAttempt(user.client, assessmentId, user.userId),
      startOrResumeAttempt(user.client, assessmentId, user.userId),
      startOrResumeAttempt(user.client, assessmentId, user.userId),
    ]);

    // All three calls must resolve to the SAME attempt row, not three
    // different ones.
    expect(a.id).toBe(b.id);
    expect(b.id).toBe(c.id);

    const { data: rows } = await admin
      .from("assessment_attempts")
      .select("id")
      .eq("assessment_id", assessmentId)
      .eq("user_id", user.userId)
      .eq("status", "in_progress");
    expect(rows.length).toBe(1);
  });
});
