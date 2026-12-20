import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { adminClient, createSignedInUser, deleteUser, hasTestCredentials } from "./helpers";
import { recordAttempt, syncCompetencyEvidenceForAttempt, listEnrolledCourseTree } from "@/lib/queries/curriculum";
import { loadDashboardData } from "@/lib/queries/dashboard";
import { ensureDailyAssignment } from "@/lib/planner";

// Phase 4/7 of the redesign brief: "lesson_progress must no longer act as
// the primary educational authority wherever it conflicts with
// competency-based progression" + the planner should consider "current
// standing" via competency evidence, not just lesson_progress.is_mastered.
// This confirms the real planner (src/lib/planner.js, called by the
// dashboard via src/lib/queries/dashboard.js) stops recommending a lesson
// whose entire tagged competency set the learner has already genuinely
// demonstrated elsewhere -- without ever marking that lesson's own
// lesson_progress as mastered, which stays the database's job alone.

const skip = !hasTestCredentials();
if (skip) {
  console.warn("Skipping planner-competency-aware integration tests: no .env.test.local found.");
}

describe.skipIf(skip)("Planner skips a lesson already covered by independent competency evidence", () => {
  const admin = adminClient();
  let userA;
  let courseId, lessonOneId, lessonTwoId;
  let evidenceCourseId, evidenceExA, evidenceExB;
  let competencyId;

  beforeAll(async () => {
    userA = await createSignedInUser(admin, { displayName: "Planner Competency Tester" });

    const { data: level, error: levelError } = await admin.from("cefr_levels").select("id").eq("code", "A1").single();
    if (levelError) throw levelError;

    const { data: comp, error: compError } = await admin
      .from("competencies")
      .insert({
        cefr_level_id: level.id,
        code: `TEST-PLANNER-${Date.now()}`,
        mode: "listening",
        title: "Planner test competency",
        description: "Can do the planner test thing.",
      })
      .select()
      .single();
    if (compError) throw compError;
    competencyId = comp.id;

    // The enrolled course the planner actually sequences through.
    const { data: course } = await admin
      .from("courses")
      .insert({ cefr_level_id: level.id, title: "Planner Test Course", status: "published" })
      .select()
      .single();
    courseId = course.id;

    const { data: mod } = await admin
      .from("modules")
      .insert({ course_id: courseId, title: "Planner Test Module", week_number: 50, status: "published" })
      .select()
      .single();

    const { data: lessonOne } = await admin
      .from("lessons")
      .insert({ module_id: mod.id, title: "Lesson One (skippable)", sort_order: 1, status: "published" })
      .select()
      .single();
    lessonOneId = lessonOne.id;

    const { data: lessonTwo } = await admin
      .from("lessons")
      .insert({ module_id: mod.id, title: "Lesson Two", sort_order: 2, status: "published" })
      .select()
      .single();
    lessonTwoId = lessonTwo.id;

    // Lesson One's own exercise is tagged with the test competency -- this
    // is what makes Lesson One *eligible* to be skipped once that
    // competency is independently demonstrated, without Lesson One itself
    // ever being attempted.
    const { data: exOne } = await admin
      .from("exercises")
      .insert({
        lesson_id: lessonOneId,
        skill: "grammar",
        type: "multiple_choice",
        stage: "guided_practice",
        prompt: "Lesson one prompt",
        content: { question: "Test?", options: ["a", "b"] },
        correct_answer: { index: 0 },
        points: 10,
        sort_order: 1,
        status: "published",
      })
      .select()
      .single();
    await admin.from("exercise_competencies").insert({ exercise_id: exOne.id, competency_id: competencyId });

    // Lesson Two is a plain, untagged lesson -- the expected fallback once
    // Lesson One is skipped.
    await admin.from("exercises").insert({
      lesson_id: lessonTwoId,
      skill: "grammar",
      type: "multiple_choice",
      stage: "guided_practice",
      prompt: "Lesson two prompt",
      content: { question: "Test 2?", options: ["a", "b"] },
      correct_answer: { index: 0 },
      points: 10,
      sort_order: 1,
      status: "published",
    });

    await admin.from("enrollments").insert({ user_id: userA.userId, course_id: courseId, status: "active" });

    // A second, separate, NOT-enrolled course purely to host two distinct
    // exercises the learner answers correctly to generate genuinely
    // independent objective evidence for the same competency Lesson One
    // teaches -- deliberately outside Lesson One/Two's own sequence, so
    // this evidence really did come from "elsewhere", not from attempting
    // Lesson One itself.
    const { data: evCourse } = await admin
      .from("courses")
      .insert({ cefr_level_id: level.id, title: "Planner Evidence Source Course", status: "published" })
      .select()
      .single();
    evidenceCourseId = evCourse.id;
    const { data: evMod } = await admin
      .from("modules")
      .insert({ course_id: evidenceCourseId, title: "Evidence Module", week_number: 49, status: "published" })
      .select()
      .single();
    const { data: evLesson } = await admin
      .from("lessons")
      .insert({ module_id: evMod.id, title: "Evidence Lesson", status: "published" })
      .select()
      .single();

    const mkEvidenceExercise = async (sortOrder) => {
      const { data } = await admin
        .from("exercises")
        .insert({
          lesson_id: evLesson.id,
          skill: "grammar",
          type: "multiple_choice",
          stage: "guided_practice",
          prompt: `Evidence prompt ${sortOrder}`,
          content: { question: "Evidence?", options: ["a", "b"] },
          correct_answer: { index: 0 },
          points: 10,
          sort_order: sortOrder,
          status: "published",
        })
        .select()
        .single();
      await admin.from("exercise_competencies").insert({ exercise_id: data.id, competency_id: competencyId });
      return data.id;
    };
    evidenceExA = await mkEvidenceExercise(1);
    evidenceExB = await mkEvidenceExercise(2);
  }, 30000);

  afterAll(async () => {
    if (courseId) await admin.from("courses").delete().eq("id", courseId);
    if (evidenceCourseId) await admin.from("courses").delete().eq("id", evidenceCourseId);
    if (userA) await deleteUser(admin, userA.userId);
  });

  it("assigns Lesson One while the competency it teaches has not been demonstrated yet", async () => {
    const assignment = await ensureDailyAssignment(userA.client, { userId: userA.userId, timezone: "UTC" });
    expect(assignment.lesson.id).toBe(lessonOneId);
  });

  it("skips Lesson One once its only competency is independently demonstrated elsewhere, without ever touching Lesson One's own lesson_progress", async () => {
    for (const exerciseId of [evidenceExA, evidenceExB]) {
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

    const { data: progress } = await admin
      .from("competency_progress")
      .select("status")
      .eq("user_id", userA.userId)
      .eq("competency_id", competencyId)
      .single();
    expect(progress.status).toBe("demonstrated");

    await admin.from("daily_assignments").delete().eq("user_id", userA.userId);
    const assignment = await ensureDailyAssignment(userA.client, { userId: userA.userId, timezone: "UTC" });
    expect(assignment.lesson.id).toBe(lessonTwoId);

    // Lesson One's own lesson_progress must still be untouched -- being
    // skipped by the planner's recommendation is not the same as being
    // mastered, which only complete_lesson() may ever set.
    const { data: lessonOneProgress } = await admin
      .from("lesson_progress")
      .select("id")
      .eq("user_id", userA.userId)
      .eq("lesson_id", lessonOneId)
      .maybeSingle();
    expect(lessonOneProgress).toBeNull();
  });

  it("flags the already-demonstrated lesson in the curriculum browser and the dashboard stat, without faking mastery", async () => {
    // Phase 4/8: the same competency-coverage signal that made the planner
    // skip Lesson One above (previous test) must also stop the Learn tab's
    // curriculum browser and the dashboard's "lessons mastered" stat from
    // reading lesson_progress alone -- both used to show a never-attempted
    // lesson as plain "not started" even though its only competency is
    // already genuinely demonstrated.
    const tree = await listEnrolledCourseTree(userA.client, userA.userId);
    const lessonOne = tree.modules.flatMap((m) => m.lessons).find((l) => l.id === lessonOneId);
    const lessonTwo = tree.modules.flatMap((m) => m.lessons).find((l) => l.id === lessonTwoId);
    expect(lessonOne.alreadyCoveredElsewhere).toBe(true);
    expect(lessonOne.progress).toBeNull(); // still honestly "never attempted" -- only the flag changed
    expect(lessonTwo.alreadyCoveredElsewhere).toBe(false);

    const dashboard = await loadDashboardData(userA.client, userA.userId, "UTC");
    expect(dashboard.demonstratedElsewhereCount).toBe(1); // only Lesson One, in the one enrolled course
    expect(dashboard.masteredLessonsCount).toBe(0); // unchanged meaning: nothing was actually passed via its own exercises
    // Today's assignment is Lesson Two (per the previous test), which is
    // not itself already-covered, so the button-label flag must be false.
    expect(dashboard.assignment.lesson.id).toBe(lessonTwoId);
    expect(dashboard.assignment.alreadyCoveredElsewhere).toBe(false);
  });
});
