import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { adminClient, createSignedInUser, deleteUser, hasTestCredentials } from "./helpers";
import { loadDashboardData } from "@/lib/queries/dashboard";
import { ensureDailyAssignment } from "@/lib/planner";

// Confirmed production bug (comprehensive-overhaul brief, section 14): a
// learner who scored 53% on a lesson still had it counted as "completed"
// everywhere -- the dashboard's stat card and the daily planner's
// sequencing both keyed off lesson_progress.status alone, which only
// means "every required activity was attempted", not "passed". This
// exercises the actual data-layer functions those pages call
// (src/lib/queries/dashboard.js, src/lib/planner.js) against a real local
// Supabase instance, the same functions the UI uses, not a re-derivation
// of their logic.

const skip = !hasTestCredentials();
if (skip) {
  console.warn("Skipping progress-consistency integration tests: no .env.test.local found.");
}

const QUESTION_COUNT = 100;

describe.skipIf(skip)("Dashboard/planner reflect mastery, not just completion", () => {
  const admin = adminClient();
  let userA;
  let courseId, lessonOneId, lessonTwoId, exerciseId;

  beforeAll(async () => {
    userA = await createSignedInUser(admin, { displayName: "Progress Consistency Tester" });

    const { data: level, error: levelError } = await admin.from("cefr_levels").select("id").eq("code", "A1").single();
    if (levelError) throw levelError;

    const { data: course, error: courseError } = await admin
      .from("courses")
      .insert({ cefr_level_id: level.id, title: "Progress Consistency Test Course", status: "published" })
      .select()
      .single();
    if (courseError) throw courseError;
    courseId = course.id;

    const { data: mod, error: moduleError } = await admin
      .from("modules")
      .insert({ course_id: courseId, title: "Progress Consistency Test Module", week_number: 51, status: "published" })
      .select()
      .single();
    if (moduleError) throw moduleError;

    const { data: lessonOne, error: lessonOneError } = await admin
      .from("lessons")
      .insert({ module_id: mod.id, title: "Lesson One", sort_order: 1, status: "published", estimated_minutes: 20 })
      .select()
      .single();
    if (lessonOneError) throw lessonOneError;
    lessonOneId = lessonOne.id;

    const { data: lessonTwo, error: lessonTwoError } = await admin
      .from("lessons")
      .insert({ module_id: mod.id, title: "Lesson Two", sort_order: 2, status: "published", estimated_minutes: 20 })
      .select()
      .single();
    if (lessonTwoError) throw lessonTwoError;
    lessonTwoId = lessonTwo.id;

    const questions = Array.from({ length: QUESTION_COUNT }, (_, i) => ({
      q: `Question ${i + 1}`,
      options: ["a", "b"],
      answerIndex: 0,
    }));

    const { data: exercise, error: exerciseError } = await admin
      .from("exercises")
      .insert({
        lesson_id: lessonOneId,
        skill: "grammar",
        type: "reading_comprehension",
        stage: "independent_practice",
        prompt: "Test prompt",
        content: { passage: "Test passage.", questions },
        points: 100,
        sort_order: 1,
        status: "published",
      })
      .select()
      .single();
    if (exerciseError) throw exerciseError;
    exerciseId = exercise.id;

    const { error: enrollError } = await admin
      .from("enrollments")
      .insert({ user_id: userA.userId, course_id: courseId, status: "active" });
    if (enrollError) throw enrollError;
  }, 30000);

  afterAll(async () => {
    if (courseId) await admin.from("courses").delete().eq("id", courseId);
    if (userA) await deleteUser(admin, userA.userId);
  });

  async function submitAndComplete(correctCount) {
    const answers = Array.from({ length: QUESTION_COUNT }, (_, i) => (i < correctCount ? 0 : 1));
    const { error: attemptError } = await userA.client.from("exercise_attempts").insert({
      user_id: userA.userId,
      exercise_id: exerciseId,
      response: { answers },
      graded_by: "auto",
    });
    expect(attemptError).toBeNull();
    const { data: row, error } = await userA.client.rpc("complete_lesson", { p_lesson_id: lessonOneId });
    expect(error).toBeNull();
    return row;
  }

  it("a 53% score is not counted as mastered on the dashboard, even though lesson_progress.status is 'completed'", async () => {
    const row = await submitAndComplete(53);
    expect(row.status).toBe("completed");
    expect(row.is_mastered).toBe(false);

    const data = await loadDashboardData(userA.client, userA.userId, "UTC");
    expect(data.masteredLessonsCount).toBe(0);
    expect(data.attemptedLessonsCount).toBe(1);
  });

  it("the daily planner keeps assigning the unmastered lesson instead of advancing to the next one", async () => {
    // Clear out whatever daily_assignments row today's earlier test run
    // may have cached, so this call recomputes from current progress.
    await admin.from("daily_assignments").delete().eq("user_id", userA.userId);

    const assignment = await ensureDailyAssignment(userA.client, { userId: userA.userId, timezone: "UTC" });
    expect(assignment.lesson.id).toBe(lessonOneId);
  });

  it("mastering the lesson lets the planner advance to the next one", async () => {
    const row = await submitAndComplete(100);
    expect(row.is_mastered).toBe(true);

    await admin.from("daily_assignments").delete().eq("user_id", userA.userId);

    const assignment = await ensureDailyAssignment(userA.client, { userId: userA.userId, timezone: "UTC" });
    expect(assignment.lesson.id).toBe(lessonTwoId);

    const data = await loadDashboardData(userA.client, userA.userId, "UTC");
    expect(data.masteredLessonsCount).toBe(1);
  });
});
