import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { adminClient, createSignedInUser, deleteUser, hasTestCredentials } from "./helpers";
import { getLessonDetail, recordAttempt, syncCompetencyEvidenceForAttempt } from "@/lib/queries/curriculum";

// Phase E (docs/EDUCATIONAL_ARCHITECTURE.md's roadmap): confirms the actual
// UI data-layer functions the /learn page calls (src/lib/queries/
// curriculum.js) -- not a re-derivation of their logic -- correctly wire a
// learner's real exercise attempts into the competency evidence ledger
// added in 00035_competency_framework.sql, for both an auto-graded
// exercise (objective evidence) and a self-assessed writing/speaking
// prompt (self_assessed evidence, which this suite confirms stays capped
// at 'practiced' through the real UI path, not just at the database-RPC
// level already covered by tests/integration/competency-framework.test.js).

const skip = !hasTestCredentials();
if (skip) {
  console.warn("Skipping competency-evidence-wiring integration tests: no .env.test.local found.");
}

describe.skipIf(skip)("Competency evidence wiring (src/lib/queries/curriculum.js)", () => {
  const admin = adminClient();
  let userA;
  let courseId, lessonId, compObjective, compSubjective;
  let exObjective, exObjective2, exSubjective;

  beforeAll(async () => {
    userA = await createSignedInUser(admin, { displayName: "Evidence Wiring Tester" });

    const { data: level, error: levelError } = await admin.from("cefr_levels").select("id").eq("code", "A1").single();
    if (levelError) throw levelError;

    const { data: course, error: courseError } = await admin
      .from("courses")
      .insert({ cefr_level_id: level.id, title: "Evidence Wiring Test Course", status: "published" })
      .select()
      .single();
    if (courseError) throw courseError;
    courseId = course.id;

    const { data: mod, error: moduleError } = await admin
      .from("modules")
      .insert({ course_id: courseId, title: "Evidence Wiring Test Module", week_number: 52, status: "published" })
      .select()
      .single();
    if (moduleError) throw moduleError;

    const { data: lesson, error: lessonError } = await admin
      .from("lessons")
      .insert({ module_id: mod.id, title: "Evidence Wiring Test Lesson", status: "published" })
      .select()
      .single();
    if (lessonError) throw lessonError;
    lessonId = lesson.id;

    const mkCompetency = async (code) => {
      const { data, error } = await admin
        .from("competencies")
        .insert({ cefr_level_id: level.id, code, mode: "listening", title: code, description: code })
        .select()
        .single();
      if (error) throw error;
      return data.id;
    };
    compObjective = await mkCompetency(`TEST-WIRE-OBJ-${Date.now()}`);
    compSubjective = await mkCompetency(`TEST-WIRE-SUBJ-${Date.now()}`);

    const { data: exO, error: exOError } = await admin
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
    if (exOError) throw exOError;
    exObjective = exO.id;

    const { data: exO2, error: exO2Error } = await admin
      .from("exercises")
      .insert({
        lesson_id: lessonId,
        skill: "grammar",
        type: "multiple_choice",
        stage: "guided_practice",
        prompt: "Test prompt (second, distinct exercise)",
        content: { question: "Test 2?", options: ["a", "b"] },
        correct_answer: { index: 0 },
        points: 10,
        sort_order: 3,
        status: "published",
      })
      .select()
      .single();
    if (exO2Error) throw exO2Error;
    exObjective2 = exO2.id;

    const { data: exS, error: exSError } = await admin
      .from("exercises")
      .insert({
        lesson_id: lessonId,
        skill: "writing",
        type: "writing_prompt",
        stage: "assessment",
        prompt: "Write about yourself",
        content: { instructions: "Write 3 sentences.", rubric: ["Uses a greeting", "States your name"] },
        points: 10,
        sort_order: 2,
        status: "published",
      })
      .select()
      .single();
    if (exSError) throw exSError;
    exSubjective = exS.id;

    await admin.from("exercise_competencies").insert([
      { exercise_id: exObjective, competency_id: compObjective },
      { exercise_id: exObjective2, competency_id: compObjective },
      { exercise_id: exSubjective, competency_id: compSubjective },
    ]);
  }, 30000);

  afterAll(async () => {
    if (courseId) await admin.from("courses").delete().eq("id", courseId);
    if (userA) await deleteUser(admin, userA.userId);
  });

  async function competencyStatus(competencyId) {
    const { data } = await admin
      .from("competency_progress")
      .select("status")
      .eq("user_id", userA.userId)
      .eq("competency_id", competencyId)
      .maybeSingle();
    return data?.status ?? "not_started";
  }

  it("getLessonDetail embeds each exercise's competency tags", async () => {
    const detail = await getLessonDetail(userA.client, lessonId, userA.userId);
    const exercise = detail.exercises.find((e) => e.id === exObjective);
    expect(exercise.exercise_competencies.map((t) => t.competency_id)).toEqual([compObjective]);
  });

  it("stays 'practiced' after retrying the SAME exercise, and only reaches 'demonstrated' once a second, distinct exercise is also correct", async () => {
    const detail = await getLessonDetail(userA.client, lessonId, userA.userId);
    const exercise1 = detail.exercises.find((e) => e.id === exObjective);
    const exercise2 = detail.exercises.find((e) => e.id === exObjective2);
    const result = { gradable: true, isCorrect: true, score: 10, maxScore: 10, assessmentMethod: "auto" };

    // Two correct submissions of the exact same exercise -- not a
    // genuinely different demonstration, per the explicit requirement
    // that independent evidence means different performances, not
    // repeated submissions of an identical exercise.
    for (let i = 0; i < 2; i += 1) {
      const attempt = await recordAttempt(userA.client, {
        userId: userA.userId,
        exerciseId: exObjective,
        response: { index: 0 },
        isCorrect: true, // ignored by the server-side grading trigger (00031); real value is recomputed
        score: 10,
        gradedBy: "auto",
      });
      await syncCompetencyEvidenceForAttempt(userA.client, { exercise: exercise1, attempt, result });
    }
    expect(await competencyStatus(compObjective)).toBe("practiced");

    const attempt2 = await recordAttempt(userA.client, {
      userId: userA.userId,
      exerciseId: exObjective2,
      response: { index: 0 },
      isCorrect: true,
      score: 10,
      gradedBy: "auto",
    });
    await syncCompetencyEvidenceForAttempt(userA.client, { exercise: exercise2, attempt: attempt2, result });
    expect(await competencyStatus(compObjective)).toBe("demonstrated");
  });

  it("a fully-met self-assessed rubric submission reaches 'practiced', and stays there across repeats", async () => {
    const detail = await getLessonDetail(userA.client, lessonId, userA.userId);
    const exercise = detail.exercises.find((e) => e.id === exSubjective);

    for (let i = 0; i < 3; i += 1) {
      const attempt = await recordAttempt(userA.client, {
        userId: userA.userId,
        exerciseId: exSubjective,
        response: { text: "Hallo, ich heiße Test." },
        isCorrect: null,
        score: 10,
        gradedBy: "self",
      });
      const result = { gradable: false, isCorrect: null, score: 10, maxScore: 10, assessmentMethod: "self" };
      await syncCompetencyEvidenceForAttempt(userA.client, { exercise, attempt, result });
    }

    expect(await competencyStatus(compSubjective)).toBe("practiced");
  });

  it("a partially-met self-assessed rubric is still recorded as evidence, but as a non-success", async () => {
    const compPartial = await (async () => {
      const { data: level } = await admin.from("cefr_levels").select("id").eq("code", "A1").single();
      const { data, error } = await admin
        .from("competencies")
        .insert({ cefr_level_id: level.id, code: `TEST-WIRE-PARTIAL-${Date.now()}`, mode: "listening", title: "x", description: "x" })
        .select()
        .single();
      if (error) throw error;
      return data.id;
    })();
    await admin.from("exercise_competencies").insert({ exercise_id: exSubjective, competency_id: compPartial });

    const detail = await getLessonDetail(userA.client, lessonId, userA.userId);
    const exercise = { ...detail.exercises.find((e) => e.id === exSubjective), exercise_competencies: [{ competency_id: compPartial }] };

    const attempt = await recordAttempt(userA.client, {
      userId: userA.userId,
      exerciseId: exSubjective,
      response: { text: "Hallo." },
      isCorrect: null,
      score: 5, // only one of two rubric criteria met
      gradedBy: "self",
    });
    const result = { gradable: false, isCorrect: null, score: 5, maxScore: 10, assessmentMethod: "self" };
    await syncCompetencyEvidenceForAttempt(userA.client, { exercise, attempt, result });

    const { data: evidence } = await admin
      .from("competency_evidence")
      .select("succeeded")
      .eq("user_id", userA.userId)
      .eq("competency_id", compPartial)
      .single();
    expect(evidence.succeeded).toBe(false);
    expect(await competencyStatus(compPartial)).toBe("practiced");
  });
});
