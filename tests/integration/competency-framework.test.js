import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { adminClient, createSignedInUser, deleteUser, hasTestCredentials } from "./helpers";

// Covers 00035_competency_framework.sql and
// 00036_retention_and_curriculum_versioning.sql: the Phase C schema from
// docs/EDUCATIONAL_ARCHITECTURE.md (competency-level progress, multiple
// independently-typed pieces of evidence, and -- the point this suite
// exists to prove -- that self-assessment alone can never, by construction,
// reach the same status as objective/partner/professional evidence).

const skip = !hasTestCredentials();
if (skip) {
  console.warn("Skipping competency-framework integration tests: no .env.test.local found.");
}

describe.skipIf(skip)("Competency framework (evidence ledger + derived progress)", () => {
  const admin = adminClient();
  let userA, userB, userAdmin;
  let a1LevelId;
  let courseId, lessonId;
  let compObjective, compSelfOnly, compMix, compVerify, compUngraded;
  let exCorrect, exCorrect2, exMix, exUngraded;
  let groupId, sessionId;

  beforeAll(async () => {
    userA = await createSignedInUser(admin, { displayName: "Competency Tester A" });
    userB = await createSignedInUser(admin, { displayName: "Competency Tester B" });
    userAdmin = await createSignedInUser(admin, { displayName: "Competency Tester Admin" });
    const { error: promoteError } = await admin.from("user_roles").upsert({ user_id: userAdmin.userId, role: "admin" });
    if (promoteError) throw promoteError;

    const { data: level, error: levelError } = await admin.from("cefr_levels").select("id").eq("code", "A1").single();
    if (levelError) throw levelError;
    a1LevelId = level.id;

    const { data: course, error: courseError } = await admin
      .from("courses")
      .insert({ cefr_level_id: a1LevelId, title: "Competency Test Course", status: "published" })
      .select()
      .single();
    if (courseError) throw courseError;
    courseId = course.id;

    const { data: mod, error: moduleError } = await admin
      .from("modules")
      .insert({ course_id: courseId, title: "Competency Test Module", week_number: 51, status: "published" })
      .select()
      .single();
    if (moduleError) throw moduleError;

    const { data: lesson, error: lessonError } = await admin
      .from("lessons")
      .insert({ module_id: mod.id, title: "Competency Test Lesson", status: "published" })
      .select()
      .single();
    if (lessonError) throw lessonError;
    lessonId = lesson.id;

    // Four dedicated test competencies, isolated from the real 27 seeded
    // ones so counting/status assertions below can't be perturbed by
    // whatever else exists in the database.
    const mkCompetency = async (code) => {
      const { data, error } = await admin
        .from("competencies")
        .insert({
          cefr_level_id: a1LevelId,
          code,
          mode: "listening",
          title: `Test competency ${code}`,
          description: `Test competency ${code}`,
        })
        .select()
        .single();
      if (error) throw error;
      return data.id;
    };
    compObjective = await mkCompetency(`TEST-OBJ-${Date.now()}`);
    compSelfOnly = await mkCompetency(`TEST-SELF-${Date.now()}`);
    compMix = await mkCompetency(`TEST-MIX-${Date.now()}`);
    compVerify = await mkCompetency(`TEST-VERIFY-${Date.now()}`);
    compUngraded = await mkCompetency(`TEST-UNGRADED-${Date.now()}`);

    const { data: ex, error: exError } = await admin
      .from("exercises")
      .insert({
        lesson_id: lessonId,
        skill: "grammar",
        type: "multiple_choice",
        stage: "guided_practice",
        prompt: "Test prompt",
        content: { question: "Test?", options: ["a", "b"] },
        correct_answer: { index: 0 },
        points: 10,
        sort_order: 1,
        status: "published",
      })
      .select()
      .single();
    if (exError) throw exError;
    exCorrect = ex.id;

    const { data: ex2, error: ex2Error } = await admin
      .from("exercises")
      .insert({
        lesson_id: lessonId,
        skill: "grammar",
        type: "multiple_choice",
        stage: "guided_practice",
        prompt: "Test prompt (second, distinct exercise for the same competency)",
        content: { question: "Test 2?", options: ["a", "b"] },
        correct_answer: { index: 0 },
        points: 10,
        sort_order: 4,
        status: "published",
      })
      .select()
      .single();
    if (ex2Error) throw ex2Error;
    exCorrect2 = ex2.id;

    const { data: exM, error: exMError } = await admin
      .from("exercises")
      .insert({
        lesson_id: lessonId,
        skill: "grammar",
        type: "multiple_choice",
        stage: "guided_practice",
        prompt: "Test prompt (mix competency)",
        content: { question: "Test?", options: ["a", "b"] },
        correct_answer: { index: 0 },
        points: 10,
        sort_order: 2,
        status: "published",
      })
      .select()
      .single();
    if (exMError) throw exMError;
    exMix = exM.id;

    const { data: exU, error: exUError } = await admin
      .from("exercises")
      .insert({
        lesson_id: lessonId,
        skill: "writing",
        type: "writing_prompt",
        stage: "assessment",
        prompt: "Write about yourself",
        content: { instructions: "Write 3 sentences.", rubric: [] },
        points: 10,
        sort_order: 2,
        status: "published",
      })
      .select()
      .single();
    if (exUError) throw exUError;
    exUngraded = exU.id;

    await admin.from("exercise_competencies").insert([
      { exercise_id: exCorrect, competency_id: compObjective },
      { exercise_id: exCorrect2, competency_id: compObjective },
      { exercise_id: exMix, competency_id: compMix },
      { exercise_id: exUngraded, competency_id: compUngraded },
    ]);

    // A shared group + practice session with both users as participants,
    // for the partner-assessment tests.
    const { data: group, error: groupError } = await userA.client
      .from("study_groups")
      .insert({ name: "Competency Test Group", created_by: userA.userId })
      .select()
      .single();
    if (groupError) throw groupError;
    groupId = group.id;
    await userA.client.from("group_members").insert({ group_id: groupId, user_id: userA.userId, role: "owner" });
    await admin.from("group_members").insert({ group_id: groupId, user_id: userB.userId, role: "member" });

    const { data: session, error: sessionError } = await userA.client
      .from("practice_sessions")
      .insert({ group_id: groupId, scheduled_at: new Date(Date.now() + 86400000).toISOString(), created_by: userA.userId })
      .select()
      .single();
    if (sessionError) throw sessionError;
    sessionId = session.id;
    await userA.client.from("session_participants").insert({ session_id: sessionId, user_id: userA.userId });
    await userB.client.from("session_participants").insert({ session_id: sessionId, user_id: userB.userId });
  }, 30000);

  afterAll(async () => {
    if (groupId) await admin.from("study_groups").delete().eq("id", groupId);
    if (courseId) await admin.from("courses").delete().eq("id", courseId);
    if (userA) await deleteUser(admin, userA.userId);
    if (userB) await deleteUser(admin, userB.userId);
    if (userAdmin) await deleteUser(admin, userAdmin.userId);
  });

  async function submitCorrectAttempt(client, exerciseId, index) {
    const { data, error } = await client
      .from("exercise_attempts")
      .insert({ user_id: client === userA.client ? userA.userId : userB.userId, exercise_id: exerciseId, response: { index }, graded_by: "auto" })
      .select()
      .single();
    expect(error).toBeNull();
    return data;
  }

  it("competencies and exercise_competencies are readable by any authenticated user but not writable by a non-admin", async () => {
    const { data: comps, error: readError } = await userA.client.from("competencies").select("code").eq("id", compObjective);
    expect(readError).toBeNull();
    expect(comps.length).toBe(1);

    const { error: writeError } = await userA.client
      .from("competencies")
      .insert({ cefr_level_id: a1LevelId, code: `FORBIDDEN-${Date.now()}`, mode: "listening", title: "x", description: "x" });
    expect(writeError).toBeTruthy();

    const { error: tagWriteError } = await userA.client
      .from("exercise_competencies")
      .insert({ exercise_id: exCorrect, competency_id: compSelfOnly });
    expect(tagWriteError).toBeTruthy();
  });

  it("sync_objective_evidence derives one evidence row per attempt, but two successes on the SAME exercise never reach 'demonstrated'", async () => {
    const attempt1 = await submitCorrectAttempt(userA.client, exCorrect, 0);
    const { data: rows1, error: err1 } = await userA.client.rpc("sync_objective_evidence", { p_exercise_attempt_id: attempt1.id });
    expect(err1).toBeNull();
    const progress1 = rows1.find((r) => r.competency_id === compObjective);
    expect(progress1.status).toBe("practiced");
    expect(progress1.objective_evidence_count).toBe(1);

    // A retry of the exact same exercise: a second successful row exists,
    // but it is not a genuinely different demonstration, so the
    // competency must still be capped at 'practiced', not 'demonstrated'.
    const attempt2 = await submitCorrectAttempt(userA.client, exCorrect, 0);
    const { data: rows2, error: err2 } = await userA.client.rpc("sync_objective_evidence", { p_exercise_attempt_id: attempt2.id });
    expect(err2).toBeNull();
    const progress2 = rows2.find((r) => r.competency_id === compObjective);
    expect(progress2.status).toBe("practiced");
    expect(progress2.objective_evidence_count).toBe(2);
  });

  it("reaches 'demonstrated' once a SECOND, genuinely different tagged exercise is also answered correctly", async () => {
    const attempt3 = await submitCorrectAttempt(userA.client, exCorrect2, 0);
    const { data: rows3, error: err3 } = await userA.client.rpc("sync_objective_evidence", { p_exercise_attempt_id: attempt3.id });
    expect(err3).toBeNull();
    const progress3 = rows3.find((r) => r.competency_id === compObjective);
    expect(progress3.status).toBe("demonstrated");
    expect(progress3.objective_evidence_count).toBe(3); // two on exCorrect + one on exCorrect2
  });

  it("produces no evidence for an ungraded (subjective) exercise attempt, without erroring", async () => {
    const { data: attempt, error: attemptError } = await userA.client
      .from("exercise_attempts")
      .insert({ user_id: userA.userId, exercise_id: exUngraded, response: { text: "Ich heiße Test." }, graded_by: "self" })
      .select()
      .single();
    expect(attemptError).toBeNull();
    expect(attempt.is_correct).toBeNull();

    const { data: rows, error } = await userA.client.rpc("sync_objective_evidence", { p_exercise_attempt_id: attempt.id });
    expect(error).toBeNull();
    expect(rows).toEqual([]);

    const { data: evidenceRows } = await admin
      .from("competency_evidence")
      .select("*")
      .eq("user_id", userA.userId)
      .eq("competency_id", compUngraded);
    expect(evidenceRows).toEqual([]);
  });

  it("self-assessed evidence alone never reaches 'demonstrated', no matter how many times it is recorded", async () => {
    for (let i = 0; i < 5; i += 1) {
      const { data: progress, error } = await userA.client.rpc("record_self_assessment", {
        p_competency_id: compSelfOnly,
        p_succeeded: true,
      });
      expect(error).toBeNull();
      expect(progress.status).toBe("practiced");
      expect(progress.objective_evidence_count).toBe(0);
      expect(progress.partner_evidence_count).toBe(0);
      expect(progress.professional_evidence_count).toBe(0);
      expect(progress.self_evidence_count).toBe(i + 1);
    }
  });

  it("rejects a self-assessment insert disguised as someone else's, or assessed_by someone other than the subject", async () => {
    const { error: wrongUser } = await userA.client
      .from("competency_evidence")
      .insert({ user_id: userB.userId, competency_id: compSelfOnly, evidence_type: "self_assessed", succeeded: true, assessed_by: userA.userId });
    expect(wrongUser).toBeTruthy();

    const { error: wrongAssessor } = await userA.client
      .from("competency_evidence")
      .insert({ user_id: userA.userId, competency_id: compSelfOnly, evidence_type: "self_assessed", succeeded: true, assessed_by: userB.userId });
    expect(wrongAssessor).toBeTruthy();
  });

  it("rejects a partner assessment of oneself, and of someone who isn't a co-participant in the named session", async () => {
    const { error: selfPartner } = await userA.client.rpc("record_partner_assessment", {
      p_subject_user_id: userA.userId,
      p_competency_id: compMix,
      p_practice_session_id: sessionId,
      p_succeeded: true,
    });
    expect(selfPartner).toBeTruthy();

    const { data: otherSession } = await userA.client
      .from("practice_sessions")
      .insert({ group_id: groupId, scheduled_at: new Date(Date.now() + 172800000).toISOString(), created_by: userA.userId })
      .select()
      .single();
    await userA.client.from("session_participants").insert({ session_id: otherSession.id, user_id: userA.userId });
    // userB never joins otherSession.
    const { error: notCoParticipant } = await userA.client.rpc("record_partner_assessment", {
      p_subject_user_id: userB.userId,
      p_competency_id: compMix,
      p_practice_session_id: otherSession.id,
      p_succeeded: true,
    });
    expect(notCoParticipant).toBeTruthy();
  });

  it("combines one objective and one partner-assessed success into 'demonstrated' for the subject", async () => {
    const attempt = await submitCorrectAttempt(userA.client, exMix, 0);
    await userA.client.rpc("sync_objective_evidence", { p_exercise_attempt_id: attempt.id });

    const { data: progress, error } = await userB.client.rpc("record_partner_assessment", {
      p_subject_user_id: userA.userId,
      p_competency_id: compMix,
      p_practice_session_id: sessionId,
      p_succeeded: true,
    });
    expect(error).toBeNull();
    expect(progress.status).toBe("demonstrated");
    expect(progress.objective_evidence_count).toBe(1);
    expect(progress.partner_evidence_count).toBe(1);
  });

  it("a single professionally-assessed success reaches 'verified' directly, and only an admin can record one", async () => {
    const { error: deniedError } = await userA.client.rpc("record_professional_assessment", {
      p_user_id: userA.userId,
      p_competency_id: compVerify,
      p_succeeded: true,
    });
    expect(deniedError).toBeTruthy();

    const { data: adminProgress, error: adminError } = await userAdmin.client.rpc("record_professional_assessment", {
      p_user_id: userA.userId,
      p_competency_id: compVerify,
      p_succeeded: true,
    });
    expect(adminError).toBeNull();
    expect(adminProgress.status).toBe("verified");
    expect(adminProgress.professional_evidence_count).toBe(1);
  });

  it("keeps competency_evidence and competency_progress private to their subject (RLS)", async () => {
    const { data: bViewOfAEvidence } = await userB.client
      .from("competency_evidence")
      .select("*")
      .eq("user_id", userA.userId)
      .eq("competency_id", compSelfOnly);
    expect(bViewOfAEvidence).toEqual([]);

    const { data: bViewOfAProgress } = await userB.client
      .from("competency_progress")
      .select("*")
      .eq("user_id", userA.userId)
      .eq("competency_id", compSelfOnly);
    expect(bViewOfAProgress).toEqual([]);
  });

  it("evidence is append-only: a regular client's update/delete silently affects nothing (RLS has no matching policy), only an app-admin can delete", async () => {
    // No UPDATE policy exists for this table at all (not even for its own
    // subject), and the only DELETE policy requires is_admin(): under RLS
    // this means a non-matching write simply filters out every row rather
    // than raising an error (PostgREST reports success with zero rows
    // affected) -- the real assertion is that the row's value/existence is
    // unchanged, not that an error was thrown.
    const { data: evidenceRow } = await admin
      .from("competency_evidence")
      .select("id, succeeded")
      .eq("user_id", userA.userId)
      .eq("competency_id", compSelfOnly)
      .limit(1)
      .single();

    await userA.client.from("competency_evidence").update({ succeeded: false }).eq("id", evidenceRow.id);
    const { data: afterUpdate } = await admin.from("competency_evidence").select("succeeded").eq("id", evidenceRow.id).single();
    expect(afterUpdate.succeeded).toBe(evidenceRow.succeeded);

    await userA.client.from("competency_evidence").delete().eq("id", evidenceRow.id);
    const { data: afterOwnDelete } = await admin.from("competency_evidence").select("id").eq("id", evidenceRow.id).maybeSingle();
    expect(afterOwnDelete).not.toBeNull();

    const { error: adminDeleteError } = await userAdmin.client.from("competency_evidence").delete().eq("id", evidenceRow.id);
    expect(adminDeleteError).toBeNull();
    const { data: afterAdminDelete } = await admin.from("competency_evidence").select("id").eq("id", evidenceRow.id).maybeSingle();
    expect(afterAdminDelete).toBeNull();
  });

  it("competency_progress cannot be written directly by any app client, admin included -- only via the recompute functions", async () => {
    // Using the app-admin (authenticated role, is_admin() = true), not the
    // service-role test-helper client -- service_role legitimately
    // bypasses RLS entirely (00016's own documented purpose for it), so it
    // would trivially "succeed" here without exercising the policy at all.
    const { error } = await userAdmin.client
      .from("competency_progress")
      .upsert({ user_id: userA.userId, competency_id: compVerify, status: "verified" }, { onConflict: "user_id,competency_id" });
    expect(error).toBeTruthy();
  });

  it("flashcards: a card can be scheduled for a competency instead of a vocabulary word, but never both or neither", async () => {
    const { data: compCard, error: compCardError } = await userA.client
      .from("flashcards")
      .insert({ user_id: userA.userId, competency_id: compMix })
      .select()
      .single();
    expect(compCardError).toBeNull();
    expect(compCard.vocabulary_id).toBeNull();

    const { data: vocabRow } = await admin.from("vocabulary").select("id").limit(1).single();

    const { error: bothError } = await userA.client
      .from("flashcards")
      .insert({ user_id: userA.userId, vocabulary_id: vocabRow.id, competency_id: compMix });
    expect(bothError).toBeTruthy();

    const { error: neitherError } = await userA.client.from("flashcards").insert({ user_id: userA.userId });
    expect(neitherError).toBeTruthy();
  });
});
