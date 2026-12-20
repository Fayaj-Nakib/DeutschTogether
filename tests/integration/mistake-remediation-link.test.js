import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { adminClient, createSignedInUser, deleteUser, hasTestCredentials } from "./helpers";

// Phase 5 "targeted mistake remediation": mistake_logs.exercise_id always
// existed, but the Progress page only ever rendered a bare description and
// a "Mark resolved" checkbox -- self-reported closure, not an actual path
// back to practice. src/app/(app)/progress/page.js now embeds
// exercises(lesson_id, lessons(id, title)) on its mistake_logs query so it
// can link straight back to the lesson that caused the mistake. This
// exercises that exact query shape against a real local Supabase instance,
// under the signed-in user's own RLS, not a re-derivation of the logic.

const skip = !hasTestCredentials();
if (skip) {
  console.warn("Skipping mistake-remediation-link integration tests: no .env.test.local found.");
}

describe.skipIf(skip)("Mistake log links back to its source lesson", () => {
  const admin = adminClient();
  let userA;
  let courseId, lessonId, exerciseId;

  beforeAll(async () => {
    userA = await createSignedInUser(admin, { displayName: "Mistake Remediation Tester" });

    const { data: level, error: levelError } = await admin.from("cefr_levels").select("id").eq("code", "A1").single();
    if (levelError) throw levelError;

    const { data: course, error: courseError } = await admin
      .from("courses")
      .insert({ cefr_level_id: level.id, title: "Mistake Remediation Test Course", status: "published" })
      .select()
      .single();
    if (courseError) throw courseError;
    courseId = course.id;

    const { data: mod, error: moduleError } = await admin
      .from("modules")
      .insert({ course_id: courseId, title: "Mistake Remediation Test Module", week_number: 48, status: "published" })
      .select()
      .single();
    if (moduleError) throw moduleError;

    const { data: lesson, error: lessonError } = await admin
      .from("lessons")
      .insert({ module_id: mod.id, title: "The Lesson That Caused The Mistake", sort_order: 1, status: "published", estimated_minutes: 20 })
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
        stage: "independent_practice",
        prompt: "Test prompt",
        content: { options: ["a", "b"] },
        correct_answer: { index: 0 },
        points: 10,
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

  it("resolves the source lesson's id and title for a mistake tied to an exercise", async () => {
    const { error: insertError } = await userA.client.from("mistake_logs").insert({
      user_id: userA.userId,
      exercise_id: exerciseId,
      skill_area: "grammar",
      description: "Mixed up der/die/das.",
    });
    expect(insertError).toBeNull();

    const { data, error } = await userA.client
      .from("mistake_logs")
      .select("*, exercises(lesson_id, lessons(id, title))")
      .eq("exercise_id", exerciseId)
      .single();

    expect(error).toBeNull();
    expect(data.exercises.lessons.id).toBe(lessonId);
    expect(data.exercises.lessons.title).toBe("The Lesson That Caused The Mistake");
  });

  it("returns a null exercises relation, not an error, for a mistake logged with no exercise_id", async () => {
    const { error: insertError } = await userA.client.from("mistake_logs").insert({
      user_id: userA.userId,
      exercise_id: null,
      skill_area: "speaking",
      description: "General pronunciation difficulty, not tied to one exercise.",
    });
    expect(insertError).toBeNull();

    const { data, error } = await userA.client
      .from("mistake_logs")
      .select("*, exercises(lesson_id, lessons(id, title))")
      .is("exercise_id", null)
      .eq("skill_area", "speaking")
      .single();

    expect(error).toBeNull();
    expect(data.exercises).toBeNull();
  });
});
