import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { adminClient, createSignedInUser, deleteUser, hasTestCredentials } from "./helpers";

// Covers the mastery system added in 00030_lesson_mastery_system.sql:
// complete_lesson() must be the only way lesson_progress.status can
// become 'completed', and it must compute the objective score/mastery
// flag itself from the caller's own exercise_attempts rather than trust
// anything the client asserts. Per the milestone brief: test 79%, 80%
// and 100% mastery outcomes, retries, refresh/resume, a failed write,
// and revisiting an already-completed lesson.
//
// Also covers 00031_server_side_exercise_grading.sql: exercise_attempts
// itself must not trust a client-supplied is_correct/score for an
// auto-gradable exercise -- the test lesson's own exercise is a
// reading_comprehension with 100 one-point questions specifically so
// "79%"/"80%"/"100%" can be produced by a genuinely correct/incorrect mix
// of answers (a real server-graded outcome), not by asserting an
// arbitrary score directly the way a pre-00031 test could.

const skip = !hasTestCredentials();
if (skip) {
  console.warn("Skipping lesson-mastery integration tests: no .env.test.local found.");
}

const QUESTION_COUNT = 100;

describe.skipIf(skip)("Lesson mastery system (complete_lesson RPC + server-side grading)", () => {
  const admin = adminClient();
  let userA;
  let courseId, lessonId, exerciseId;
  let reviewLessonId, reviewExerciseId;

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

    // 100 one-point multiple-choice-style questions (answerIndex always 0,
    // "a" correct / "b" wrong) so a correct count out of 100 lines up
    // exactly with a percentage: 79 correct -> 79%, 80 -> 80%, 100 -> 100%.
    const questions = Array.from({ length: QUESTION_COUNT }, (_, i) => ({
      q: `Question ${i + 1}`,
      options: ["a", "b"],
      answerIndex: 0,
    }));

    const { data: exercise, error: exerciseError } = await admin
      .from("exercises")
      .insert({
        lesson_id: lessonId,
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

    // A second, independent lesson+exercise fixture dedicated to the
    // sticky-mastery regression test below -- kept separate from the
    // shared-state tests above (which rely on running in sequence against
    // the same lessonId) so neither can interfere with the other's
    // assertions.
    const { data: reviewLesson, error: reviewLessonError } = await admin
      .from("lessons")
      .insert({ module_id: mod.id, title: "Mastery Review Test Lesson", status: "published" })
      .select()
      .single();
    if (reviewLessonError) throw reviewLessonError;
    reviewLessonId = reviewLesson.id;

    const { data: reviewExercise, error: reviewExerciseError } = await admin
      .from("exercises")
      .insert({
        lesson_id: reviewLessonId,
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
    if (reviewExerciseError) throw reviewExerciseError;
    reviewExerciseId = reviewExercise.id;
  }, 30000);

  afterAll(async () => {
    if (courseId) await admin.from("courses").delete().eq("id", courseId);
    if (userA) await deleteUser(admin, userA.userId);
  });

  /** Submits an honest attempt with exactly `correctCount` right answers
   * out of 100 -- the server's own grading trigger (00031) computes
   * is_correct/score from this response; nothing here asserts a score. */
  async function submitAttemptTo(targetExerciseId, correctCount) {
    const answers = Array.from({ length: QUESTION_COUNT }, (_, i) => (i < correctCount ? 0 : 1));
    const { data, error } = await userA.client
      .from("exercise_attempts")
      .insert({
        user_id: userA.userId,
        exercise_id: targetExerciseId,
        response: { answers },
        graded_by: "auto",
      })
      .select()
      .single();
    expect(error).toBeNull();
    return data;
  }

  function submitAttempt(correctCount) {
    return submitAttemptTo(exerciseId, correctCount);
  }

  it("the server, not the client, computes is_correct/score from the response (79/100 correct -> score 79)", async () => {
    const row = await submitAttempt(79);
    expect(Number(row.score)).toBe(79);
    expect(row.is_correct).toBe(false);
  });

  it("ignores/overwrites a forged is_correct/score on direct insert, grading from the real response instead", async () => {
    const answers = Array.from({ length: QUESTION_COUNT }, () => 1); // every answer wrong
    const { data: row, error } = await userA.client
      .from("exercise_attempts")
      .insert({
        user_id: userA.userId,
        exercise_id: exerciseId,
        response: { answers },
        is_correct: true, // forged
        score: 100, // forged
        graded_by: "auto",
      })
      .select()
      .single();
    expect(error).toBeNull();
    // The server recomputed it from the (all-wrong) response, not from
    // what was claimed on the way in.
    expect(row.is_correct).toBe(false);
    expect(Number(row.score)).toBe(0);
  });

  it("also re-grades on UPDATE, so a client cannot patch an existing attempt to look correct after the fact", async () => {
    const row = await submitAttempt(0);
    expect(Number(row.score)).toBe(0);

    const { data: patched, error } = await userA.client
      .from("exercise_attempts")
      .update({ score: 100, is_correct: true }) // response is untouched, still all-wrong
      .eq("id", row.id)
      .select()
      .single();
    expect(error).toBeNull();
    expect(patched.is_correct).toBe(false);
    expect(Number(patched.score)).toBe(0);
  });

  it("does not mark mastery at 79%, does at the 80% threshold and at 100%, as retries improve the score", async () => {
    await submitAttempt(79);
    let { data: row, error } = await userA.client.rpc("complete_lesson", { p_lesson_id: lessonId });
    expect(error).toBeNull();
    expect(Number(row.objective_score)).toBe(79);
    expect(row.is_mastered).toBe(false);
    expect(row.required_completed).toBe(1);
    expect(row.required_total).toBe(1);
    // All required activities were attempted, so the lesson is "completed"
    // even though it isn't yet mastered -- the two are tracked separately.
    expect(row.status).toBe("completed");

    await submitAttempt(80);
    ({ data: row, error } = await userA.client.rpc("complete_lesson", { p_lesson_id: lessonId }));
    expect(error).toBeNull();
    expect(Number(row.objective_score)).toBe(80);
    expect(row.is_mastered).toBe(true);

    await submitAttempt(100);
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

    await submitAttempt(100);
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

  // Covers 00034_sticky_mastery_on_review.sql: once is_mastered has been
  // earned, a later review attempt that scores worse must not un-master
  // the lesson, and the displayed score must never contradict the
  // "Mastered" badge by dropping below the best score already achieved.
  it("does not revert is_mastered or drop the score when a later review attempt scores worse", async () => {
    await submitAttemptTo(reviewExerciseId, 100);
    let { data: row, error } = await userA.client.rpc("complete_lesson", { p_lesson_id: reviewLessonId });
    expect(error).toBeNull();
    expect(row.is_mastered).toBe(true);
    expect(Number(row.objective_score)).toBe(100);

    // A poor-scoring review attempt on the same exercise: the latest
    // attempt alone would compute as 0%, but mastery and score must stick.
    await submitAttemptTo(reviewExerciseId, 0);
    ({ data: row, error } = await userA.client.rpc("complete_lesson", { p_lesson_id: reviewLessonId }));
    expect(error).toBeNull();
    expect(row.is_mastered).toBe(true);
    expect(Number(row.objective_score)).toBe(100);
    expect(Number(row.score)).toBe(100);

    const { data: persisted, error: readError } = await userA.client
      .from("lesson_progress")
      .select("*")
      .eq("user_id", userA.userId)
      .eq("lesson_id", reviewLessonId)
      .single();
    expect(readError).toBeNull();
    expect(persisted.is_mastered).toBe(true);
    expect(Number(persisted.objective_score)).toBe(100);
  });
});
