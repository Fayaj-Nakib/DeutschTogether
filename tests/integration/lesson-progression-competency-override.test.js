import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { adminClient, createSignedInUser, deleteUser, hasTestCredentials } from "./helpers";
import { recordAttempt, syncCompetencyEvidenceForAttempt } from "@/lib/queries/curriculum";
import { getAlreadyCoveredLessonIds } from "@/lib/planner";
import { getLessonDisplayStatus, LESSON_DISPLAY_STATUS } from "@/lib/lesson-status";

// Reassessment of the earlier "lesson_progress primacy" fix: that pass only
// changed *display* (a badge, a stat card). The real, user-facing "required
// progression" gate lives in src/app/(app)/learn/page.js's LessonResults:
// after finishing a lesson, "Next lesson" is only offered when the lesson
// is considered passed -- otherwise the learner is stuck on "Retry lesson"
// with no way to move forward, which is the actual enforcement mechanism,
// not the badge next to it. This test exercises the exact data (progress
// row + competency coverage) and the exact pure function
// (getLessonDisplayStatus) that component uses to decide which state it's
// in, against a real local Supabase instance, to confirm a learner who
// scored well below this lesson's own mastery threshold -- but who has
// already genuinely, independently demonstrated every competency it
// teaches -- is no longer stuck unable to progress.

const skip = !hasTestCredentials();
if (skip) {
  console.warn("Skipping lesson-progression-competency-override integration tests: no .env.test.local found.");
}

describe.skipIf(skip)("A below-threshold lesson score no longer blocks progression once its competencies are independently demonstrated", () => {
  const admin = adminClient();
  let userA;
  let courseId, lessonId, competencyId;
  let taggedExA, taggedExB;
  const fillerExerciseIds = [];

  beforeAll(async () => {
    userA = await createSignedInUser(admin, { displayName: "Progression Override Tester" });

    const { data: level, error: levelError } = await admin.from("cefr_levels").select("id").eq("code", "A1").single();
    if (levelError) throw levelError;

    const { data: comp, error: compError } = await admin
      .from("competencies")
      .insert({
        cefr_level_id: level.id,
        code: `TEST-PROGRESSION-${Date.now()}`,
        mode: "listening",
        title: "Progression override test competency",
        description: "Can do the progression override test thing.",
      })
      .select()
      .single();
    if (compError) throw compError;
    competencyId = comp.id;

    const { data: course } = await admin
      .from("courses")
      .insert({ cefr_level_id: level.id, title: "Progression Override Test Course", status: "published" })
      .select()
      .single();
    courseId = course.id;

    const { data: mod } = await admin
      .from("modules")
      .insert({ course_id: courseId, title: "Progression Override Test Module", week_number: 46, status: "published" })
      .select()
      .single();

    const { data: lesson } = await admin
      .from("lessons")
      .insert({ module_id: mod.id, title: "Progression Override Lesson", sort_order: 1, status: "published" })
      .select()
      .single();
    lessonId = lesson.id;

    const mkExercise = async (sortOrder) => {
      const { data } = await admin
        .from("exercises")
        .insert({
          lesson_id: lessonId,
          skill: "grammar",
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

    // Two exercises tagged with the competency -- answered correctly below,
    // genuinely independent evidence (distinct exercise ids).
    taggedExA = await mkExercise(1);
    taggedExB = await mkExercise(2);
    await admin.from("exercise_competencies").insert([
      { exercise_id: taggedExA, competency_id: competencyId },
      { exercise_id: taggedExB, competency_id: competencyId },
    ]);

    // Three untagged filler exercises the learner answers wrong, so the
    // lesson's overall objective score (20/50 = 40%) falls well below the
    // 80% mastery_threshold despite both competency-tagged answers being
    // correct.
    for (let i = 3; i <= 5; i++) {
      fillerExerciseIds.push(await mkExercise(i));
    }

    await admin.from("enrollments").insert({ user_id: userA.userId, course_id: courseId, status: "active" });
  }, 30000);

  afterAll(async () => {
    if (courseId) await admin.from("courses").delete().eq("id", courseId);
    if (userA) await deleteUser(admin, userA.userId);
  });

  it("completes the lesson below its mastery threshold, but the competency it teaches still reaches 'demonstrated' and unblocks progression", async () => {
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
        exercise: { exercise_competencies: [{ competency_id: competencyId }] },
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

    const { data: lessonProgress, error: completeError } = await userA.client.rpc("complete_lesson", {
      p_lesson_id: lessonId,
    });
    expect(completeError).toBeNull();
    expect(lessonProgress.status).toBe("completed");
    expect(lessonProgress.is_mastered).toBe(false); // 20/50 = 40%, below the 80% threshold

    const { data: competencyProgress } = await admin
      .from("competency_progress")
      .select("status")
      .eq("user_id", userA.userId)
      .eq("competency_id", competencyId)
      .single();
    expect(competencyProgress.status).toBe("demonstrated");

    // This is the exact signal the real "Next lesson" gate in
    // LessonResults reads (via LessonDetail's alreadyCoveredIds fetch).
    const alreadyCoveredIds = await getAlreadyCoveredLessonIds(userA.client, userA.userId);
    expect(alreadyCoveredIds.has(lessonId)).toBe(true);

    // And this is the exact pure function + composition LessonResults uses
    // to decide whether "Next lesson" is offered at all.
    const displayStatus = getLessonDisplayStatus(lessonProgress, { alreadyCoveredElsewhere: true });
    expect(displayStatus).toBe(LESSON_DISPLAY_STATUS.ALREADY_DEMONSTRATED);
    const passed =
      displayStatus === LESSON_DISPLAY_STATUS.MASTERED || displayStatus === LESSON_DISPLAY_STATUS.ALREADY_DEMONSTRATED;
    expect(passed).toBe(true);

    // Mastery itself must stay exactly what it was -- this never rewrites
    // is_mastered or the lesson's own score. Only the planner/UI's
    // *recommendation* about what to do next changes.
    const { data: freshProgress } = await admin
      .from("lesson_progress")
      .select("is_mastered, status, score")
      .eq("user_id", userA.userId)
      .eq("lesson_id", lessonId)
      .single();
    expect(freshProgress.is_mastered).toBe(false);
    expect(freshProgress.score).toBe(40);
  });
});
