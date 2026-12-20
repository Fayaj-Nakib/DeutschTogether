import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { adminClient, createSignedInUser, deleteUser, hasTestCredentials } from "./helpers";
import { getSpeakingCompetencies, recordPartnerAssessment, getPartnerFeedback } from "@/lib/queries/competencies";

// Phase 6 of the redesign brief: confirms the actual query-layer functions
// the groups page's "Assess a partner" dialog calls
// (src/lib/queries/competencies.js) correctly wire a real two-person
// practice session into record_partner_assessment() (00035) -- not just
// the RPC in isolation, which tests/integration/competency-framework.test.js
// already covers.

const skip = !hasTestCredentials();
if (skip) {
  console.warn("Skipping partner-assessment wiring integration tests: no .env.test.local found.");
}

describe.skipIf(skip)("Partner-assessment wiring (src/lib/queries/competencies.js)", () => {
  const admin = adminClient();
  let userA, userB;
  let groupId, sessionId;

  beforeAll(async () => {
    userA = await createSignedInUser(admin, { displayName: "Partner Assessment Tester A" });
    userB = await createSignedInUser(admin, { displayName: "Partner Assessment Tester B" });

    const { data: group, error: groupError } = await admin
      .from("study_groups")
      .insert({ name: "Partner Assessment Test Group", created_by: userA.userId })
      .select()
      .single();
    if (groupError) throw groupError;
    groupId = group.id;

    await admin.from("group_members").insert([
      { group_id: groupId, user_id: userA.userId, role: "owner" },
      { group_id: groupId, user_id: userB.userId, role: "member" },
    ]);

    const { data: session, error: sessionError } = await admin
      .from("practice_sessions")
      .insert({ group_id: groupId, scheduled_at: new Date(Date.now() - 3600_000).toISOString(), created_by: userA.userId })
      .select()
      .single();
    if (sessionError) throw sessionError;
    sessionId = session.id;

    // Simulates both partners having clicked "Going" via setRsvp() before
    // the session -- record_partner_assessment() requires both to be real
    // session_participants rows, not just group members.
    await admin.from("session_participants").insert([
      { session_id: sessionId, user_id: userA.userId, rsvp_status: "going" },
      { session_id: sessionId, user_id: userB.userId, rsvp_status: "going" },
    ]);
  }, 30000);

  afterAll(async () => {
    if (groupId) await admin.from("study_groups").delete().eq("id", groupId);
    if (userA) await deleteUser(admin, userA.userId);
    if (userB) await deleteUser(admin, userB.userId);
  });

  it("getSpeakingCompetencies returns only spoken_interaction/spoken_production competencies", async () => {
    const competencies = await getSpeakingCompetencies(userA.client);
    expect(competencies.length).toBeGreaterThan(0);
    for (const c of competencies) {
      expect(["spoken_interaction", "spoken_production"]).toContain(c.mode);
    }
    expect(competencies.some((c) => c.code === "SI1")).toBe(true);
    expect(competencies.some((c) => c.code === "L1")).toBe(false);
    // The description is what the UI shows as the rubric a partner judges
    // against -- it must actually be present, not an empty/placeholder
    // field, for the rubric to be genuinely transparent.
    expect(competencies.every((c) => typeof c.description === "string" && c.description.length > 0)).toBe(true);
  });

  it("recordPartnerAssessment records real evidence and updates the subject's progress", async () => {
    const { data: competencyRows } = await admin.from("competencies").select("id").eq("code", "SI1").limit(1);
    const competencyId = competencyRows[0].id;

    await recordPartnerAssessment(userA.client, {
      subjectUserId: userB.userId,
      competencyId,
      practiceSessionId: sessionId,
      succeeded: true,
      notes: "Introduced herself clearly and confidently.",
    });

    const { data: evidence } = await admin
      .from("competency_evidence")
      .select("evidence_type, succeeded, assessed_by, notes")
      .eq("user_id", userB.userId)
      .eq("competency_id", competencyId)
      .eq("practice_session_id", sessionId)
      .single();
    expect(evidence.evidence_type).toBe("partner_assessed");
    expect(evidence.succeeded).toBe(true);
    expect(evidence.assessed_by).toBe(userA.userId);
    expect(evidence.notes).toBe("Introduced herself clearly and confidently.");

    const { data: progress } = await admin
      .from("competency_progress")
      .select("status")
      .eq("user_id", userB.userId)
      .eq("competency_id", competencyId)
      .single();
    expect(progress.status).toBe("practiced");
  });

  it("getPartnerFeedback surfaces the assessment back to its subject, with the assessor's name", async () => {
    const feedback = await getPartnerFeedback(userB.client, userB.userId);
    const row = feedback.find((f) => f.competencies?.code === "SI1");
    expect(row).toBeTruthy();
    expect(row.succeeded).toBe(true);
    expect(row.notes).toBe("Introduced herself clearly and confidently.");
    expect(row.assessed_by?.display_name).toBe("Partner Assessment Tester A");
  });

  it("does not surface a subject's own partner assessments to the assessor who wrote them", async () => {
    // getPartnerFeedback is called with the viewer's own id as the subject
    // filter -- confirms it can't be used to read what was recorded about
    // someone else just by passing their id, beyond what RLS already
    // permits (the assessor's own RLS "owner or admin" policy only ever
    // lets them select evidence rows where THEY are the subject, i.e.
    // user_id = auth.uid()).
    const feedback = await getPartnerFeedback(userA.client, userB.userId);
    expect(feedback).toEqual([]);
  });

  it("rejects assessing someone who isn't a participant of that session, same as the raw RPC", async () => {
    const outsider = await createSignedInUser(admin, { displayName: "Not In This Session" });
    try {
      const { data: competencyRows } = await admin.from("competencies").select("id").eq("code", "SI2").limit(1);
      const competencyId = competencyRows[0].id;
      await expect(
        recordPartnerAssessment(userA.client, {
          subjectUserId: outsider.userId,
          competencyId,
          practiceSessionId: sessionId,
          succeeded: true,
        })
      ).rejects.toThrow();
    } finally {
      await deleteUser(admin, outsider.userId);
    }
  });
});
