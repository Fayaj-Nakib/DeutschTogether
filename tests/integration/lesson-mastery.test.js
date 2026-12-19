import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { adminClient, createSignedInUser, deleteUser, hasTestCredentials } from "./helpers";

// Covers the mastery system added in 00030_lesson_mastery_system.sql:
// complete_lesson() must be the only way lesson_progress.status can
// become 'completed', and it must compute the objective score/mastery
// flag itself from the caller's own exercise_attempts rather than trust
// anything the client asserts. Per the milestone brief: test 79%, 80%
// and 100% mastery outcomes, retries, refresh/resume, a failed write,
// and revisiting an already-completed lesson.

const skip = !hasTestCredentials();
if (skip) {
  console.warn("Skipping lesson-mastery integration tests: no .env.test.local found.");
}

describe.skipIf(skip)("Lesson mastery system (complete_lesson RPC)", () => {
  const admin = adminClient();
  let userA;
  let courseId, lessonId, exerciseId;

  beforeAll(async () => {
    userA = await createSignedInUser(admin, { displayName: "Mastery Tester" });

    const { data: level, error: levelError } = await admin.from("cefr_levels").select("id").eq("code", "A1").single();
    if (levelError) throw levelError;

    const { data: course, error: courseError } = await admin
      .from("courses")
      .insert({ cefr_level_id: level.id, title: "Mastery Test Course", status: "published" })
      .select()
      .single();
    if (courseError) throw courseError;
    courseId = course.id;

    const { data: mod, error: moduleError } = await admin
      .from("modules")
      .insert({ course_id: courseId, title: "Mastery Test Module", week_number: 50, status: "published" })
      .select()
      .single();
    if (moduleError) throw moduleError;

    const { data: lesson, error: lessonError } = await admin
      .from("lessons")
      .insert({ module_id: mod.id, title: "Mastery Test Lesson", status: "published" })
      .select()
      .single();
    if (lessonError) throw lessonError;
    lessonId = lesson.id;

    const { data: exercise, error: exerciseError } = await admin
      .from("exercises")
      .insert({
        lesson_id: lessonId,
        skill: "grammar",
        type: "multiple_choice",
        stage: "guided_practice",
        prompt: "Test prompt",
        content: { options: ["a", "b"] },
        correct_answer: { index: 0 },
        points: 100,
        sort_order: 1,
        status: "published",
      })
      .select()
      .single();
    if (exerciseError) throw exerciseError;
    exerciseId = exercise.id;
  }, 30000);

  afterAll(async () => {
    if (courseId) await admin.from("courses").delete().eq("id", courseId);
    if (userA) await deleteUser(admin, userA.userId);
  });

  async function recordAttempt(score) {
    const { error } = await userA.client.from("exercise_attempts").insert({
      user_id: userA.userId,
      exercise_id: exerciseId,
      response: { index: 0 },
      is_correct: score === 100,
      score,
      graded_by: "auto",
    });
    expect(error).toBeNull();
  }

  it("does not mark mastery at 79%, does at the 80% threshold and at 100%, as retries improve the score", async () => {
    await recordAttempt(79);
    let { data: row, error } = await userA.client.rpc("complete_lesson", { p_lesson_id: lessonId });
    expect(error).toBeNull();
    expect(Number(row.objective_score)).toBe(79);
    expect(row.is_mastered).toBe(false);
    expect(row.required_completed).toBe(1);
    expect(row.required_total).toBe(1);
    // All required activities were attempted, so the lesson is "completed"
    // even though it isn't yet mastered -- the two are tracked separately.
    expect(row.status).toBe("completed");

    await recordAttempt(80);
    ({ data: row, error } = await userA.client.rpc("complete_lesson", { p_lesson_id: lessonId }));
    expect(error).toBeNull();
    expect(Number(row.objective_score)).toBe(80);
    expect(row.is_mastered).toBe(true);

    await recordAttempt(100);
    ({ data: row, error } = await userA.client.rpc("complete_lesson", { p_lesson_id: lessonId }));
    expect(error).toBeNull();
    expect(Number(row.objective_score)).toBe(100);
    expect(row.is_mastered).toBe(true);
  });

  it("preserves the original completion time across refresh/resume calls and later retries", async () => {
    const { data: first, error: firstError } = await userA.client.rpc("complete_lesson", { p_lesson_id: lessonId });
    expect(firstError).toBeNull();
    const firstCompletedAt = first.completed_at;
    expect(firstCompletedAt).not.toBeNull();

    // Refresh/resume: calling again with no new attempts must not move
    // (or clear) the original completion timestamp.
    const { data: again, error: againError } = await userA.client.rpc("complete_lesson", { p_lesson_id: lessonId });
    expect(againError).toBeNull();
    expect(again.completed_at).toBe(firstCompletedAt);

    await recordAttempt(100);
    const { data: afterRetry, error: retryError } = await userA.client.rpc("complete_lesson", { p_lesson_id: lessonId });
    expect(retryError).toBeNull();
    expect(afterRetry.completed_at).toBe(firstCompletedAt);
  });

  it("fails loudly (does not silently succeed) for a lesson id that doesn't exist", async () => {
    const { error } = await userA.client.rpc("complete_lesson", { p_lesson_id: "00000000-0000-0000-0000-000000000000" });
    expect(error).toBeTruthy();
  });

  it("blocks a direct client write that sets status = 'completed', bypassing complete_lesson()", async () => {
    const { error } = await userA.client
      .from("lesson_progress")
      .upsert({ user_id: userA.userId, lesson_id: lessonId, status: "completed", score: 100 }, { onConflict: "user_id,lesson_id" });
    expect(error).toBeTruthy();

    // Revisiting an already-completed lesson: the server-computed row from
    // the earlier RPC calls must stay intact, not get overwritten by this
    // rejected write.
    const { data: row, error: readError } = await userA.client
      .from("lesson_progress")
      .select("*")
      .eq("user_id", userA.userId)
      .eq("lesson_id", lessonId)
      .single();
    expect(readError).toBeNull();
    expect(Number(row.objective_score)).toBe(100);
    expect(row.status).toBe("completed");
  });
});
