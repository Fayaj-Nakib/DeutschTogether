import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { adminClient, createSignedInUser, deleteUser, hasTestCredentials } from "./helpers";
import { recordAttempt, syncCompetencyEvidenceForAttempt } from "@/lib/queries/curriculum";
import { getAlreadyCoveredLessonIds } from "@/lib/planner";

// Validates the redesign brief's governing continuation message, item 2:
// competency_prerequisites (00035) sat at zero rows until this session
// populated it from docs/A1_SYLLABUS.md's anchor-unit map (see
// supabase/seed.sql's new insert block). Populating the table alone
// changes nothing by itself unless something actually reads it -- this
// confirms planner.js's lessonsAlreadyCoveredElsewhere() now does, using
// the real seeded SP5 -> SP3 edge (past-tense narration depends on
// present-tense routine description): a competency "demonstrated" through
// evidence that never touched its own prerequisite must not let the
// planner mark a lesson teaching it as already covered, until the
// prerequisite is itself at least practiced.

const skip = !hasTestCredentials();
if (skip) {
  console.warn("Skipping competency-prerequisite-gating integration tests: no .env.test.local found.");
}

describe.skipIf(skip)("Prerequisite-gated 'already covered elsewhere' lesson skipping", () => {
  const admin = adminClient();
  let userA;
  let courseId;
  let targetLessonId, sp5Id, sp3Id;
  let taggedExA, taggedExB;
  const fillerExerciseIds = [];
  let prereqLessonId, prereqExerciseId;

  beforeAll(async () => {
    userA = await createSignedInUser(admin, { displayName: "Prerequisite Gating Tester" });

    const [{ data: sp5 }, { data: sp3 }] = await Promise.all([
      admin.from("competencies").select("id").eq("code", "SP5").single(),
      admin.from("competencies").select("id").eq("code", "SP3").single(),
    ]);
    sp5Id = sp5.id;
    sp3Id = sp3.id;

    // Sanity-check the actual seeded edge this test relies on exists --
    // if supabase/seed.sql's prerequisite data ever changes, this test
    // should fail loudly here rather than silently testing nothing.
    const { data: edge, error: edgeError } = await admin
      .from("competency_prerequisites")
      .select("id")
      .eq("competency_id", sp5Id)
      .eq("prerequisite_id", sp3Id)
      .maybeSingle();
    if (edgeError) throw edgeError;
    if (!edge) throw new Error("Expected seeded prerequisite SP5 -> SP3 not found; has supabase/seed.sql changed?");

    const { data: level } = await admin.from("cefr_levels").select("id").eq("code", "A1").single();

    const { data: course } = await admin
      .from("courses")
      .insert({ cefr_level_id: level.id, title: "Prerequisite Gating Test Course", status: "published" })
      .select()
      .single();
    courseId = course.id;

    const { data: mod } = await admin
      .from("modules")
      .insert({ course_id: courseId, title: "Prerequisite Gating Test Module", week_number: 48, status: "published" })
      .select()
      .single();

    const { data: lesson } = await admin
      .from("lessons")
      .insert({ module_id: mod.id, title: "SP5 Test Lesson", sort_order: 1, status: "published" })
      .select()
      .single();
    targetLessonId = lesson.id;

    // A separate lesson/module to host the SP3 "prerequisite practiced"
    // evidence -- genuinely independent of the target lesson, mirroring
    // how a real learner's SP3 evidence would come from a different
    // lesson entirely, not from this one.
    const { data: prereqMod } = await admin
      .from("modules")
      .insert({ course_id: courseId, title: "Prerequisite Source Module", week_number: 49, status: "published" })
      .select()
      .single();
    const { data: prereqLesson } = await admin
      .from("lessons")
      .insert({ module_id: prereqMod.id, title: "SP3 Source Lesson", sort_order: 1, status: "published" })
      .select()
      .single();
    prereqLessonId = prereqLesson.id;

    const mkExercise = async (lessonId, sortOrder) => {
      const { data } = await admin
        .from("exercises")
        .insert({
          lesson_id: lessonId,
          skill: "speaking",
          type: "multiple_choice",
          stage: "guided_practice",
          prompt: `Exercise ${sortOrder}`,
          content: { question: "Test?", options: ["a", "b"] },
          correct_answer: { index: 0 },
          points: 10,
          sort_order: sortOrder,
          status: "published",
        })
        .select()
        .single();
      return data.id;
    };

    taggedExA = await mkExercise(targetLessonId, 1);
    taggedExB = await mkExercise(targetLessonId, 2);
    await admin.from("exercise_competencies").insert([
      { exercise_id: taggedExA, competency_id: sp5Id },
      { exercise_id: taggedExB, competency_id: sp5Id },
    ]);

    for (let i = 3; i <= 5; i++) {
      fillerExerciseIds.push(await mkExercise(targetLessonId, i));
    }

    prereqExerciseId = await mkExercise(prereqLessonId, 1);
    await admin.from("exercise_competencies").insert({ exercise_id: prereqExerciseId, competency_id: sp3Id });

    await admin.from("enrollments").insert({ user_id: userA.userId, course_id: courseId, status: "active" });
  }, 30000);

  afterAll(async () => {
    if (courseId) await admin.from("courses").delete().eq("id", courseId);
    if (userA) await deleteUser(admin, userA.userId);
  });

  it("does not mark the lesson covered once SP5 is demonstrated, while its SP3 prerequisite is still not_started", async () => {
    for (const exerciseId of [taggedExA, taggedExB]) {
      const attempt = await recordAttempt(userA.client, {
        userId: userA.userId,
        exerciseId,
        response: { index: 0 },
        isCorrect: true,
        score: 10,
        gradedBy: "auto",
      });
      await syncCompetencyEvidenceForAttempt(userA.client, {
        exercise: { exercise_competencies: [{ competency_id: sp5Id }] },
        attempt,
        result: { gradable: true, isCorrect: true, score: 10, maxScore: 10, assessmentMethod: "auto" },
      });
    }
    for (const exerciseId of fillerExerciseIds) {
      await recordAttempt(userA.client, {
        userId: userA.userId,
        exerciseId,
        response: { index: 1 },
        isCorrect: false,
        score: 0,
        gradedBy: "auto",
      });
    }

    const { data: sp5Progress } = await admin
      .from("competency_progress")
      .select("status")
      .eq("user_id", userA.userId)
      .eq("competency_id", sp5Id)
      .single();
    expect(sp5Progress.status).toBe("demonstrated");

    const { data: sp3Progress } = await admin
      .from("competency_progress")
      .select("status")
      .eq("user_id", userA.userId)
      .eq("competency_id", sp3Id)
      .maybeSingle();
    expect(sp3Progress).toBeNull(); // no evidence at all yet -- effectively not_started

    const alreadyCoveredIds = await getAlreadyCoveredLessonIds(userA.client, userA.userId);
    expect(alreadyCoveredIds.has(targetLessonId)).toBe(false);
  });

  it("marks the lesson covered once SP3 (the prerequisite) also reaches at least 'practiced'", async () => {
    const prereqAttempt = await recordAttempt(userA.client, {
      userId: userA.userId,
      exerciseId: prereqExerciseId,
      response: { index: 0 },
      isCorrect: true,
      score: 10,
      gradedBy: "auto",
    });
    await syncCompetencyEvidenceForAttempt(userA.client, {
      exercise: { exercise_competencies: [{ competency_id: sp3Id }] },
      attempt: prereqAttempt,
      result: { gradable: true, isCorrect: true, score: 10, maxScore: 10, assessmentMethod: "auto" },
    });

    const { data: sp3Progress } = await admin
      .from("competency_progress")
      .select("status")
      .eq("user_id", userA.userId)
      .eq("competency_id", sp3Id)
      .single();
    expect(sp3Progress.status).toBe("practiced");

    const alreadyCoveredIds = await getAlreadyCoveredLessonIds(userA.client, userA.userId);
    expect(alreadyCoveredIds.has(targetLessonId)).toBe(true);
  });
});
