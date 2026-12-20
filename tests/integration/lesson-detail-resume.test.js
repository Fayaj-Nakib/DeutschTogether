import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { adminClient, createSignedInUser, deleteUser, hasTestCredentials } from "./helpers";
import { getLessonDetail, recordAttempt } from "@/lib/queries/curriculum";

// Phase 3 pause/resume: getLessonDetail() must tell the UI which exercises
// in a lesson the learner already has a recorded response for, via a new
// previousResponse field per exercise, so a learner who leaves a lesson
// partway through and comes back later doesn't have every exercise --
// including ones they already answered -- re-presented as blank. This
// exercises the real query function (src/lib/queries/curriculum.js)
// against a local Supabase instance.

const skip = !hasTestCredentials();
if (skip) {
  console.warn("Skipping lesson-detail-resume integration tests: no .env.test.local found.");
}

describe.skipIf(skip)("getLessonDetail reports each exercise's previously recorded response", () => {
  const admin = adminClient();
  let userA;
  let courseId, lessonId, exerciseOneId, exerciseTwoId, exerciseThreeId;

  beforeAll(async () => {
    userA = await createSignedInUser(admin, { displayName: "Lesson Resume Tester" });

    const { data: level, error: levelError } = await admin.from("cefr_levels").select("id").eq("code", "A1").single();
    if (levelError) throw levelError;

    const { data: course } = await admin
      .from("courses")
      .insert({ cefr_level_id: level.id, title: "Resume Test Course", status: "published" })
      .select()
      .single();
    courseId = course.id;

    const { data: mod } = await admin
      .from("modules")
      .insert({ course_id: courseId, title: "Resume Test Module", week_number: 45, status: "published" })
      .select()
      .single();

    const { data: lesson } = await admin
      .from("lessons")
      .insert({ module_id: mod.id, title: "Resume Test Lesson", status: "published" })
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
    exerciseOneId = await mkExercise(1);
    exerciseTwoId = await mkExercise(2);
    exerciseThreeId = await mkExercise(3);

    await admin.from("enrollments").insert({ user_id: userA.userId, course_id: courseId, status: "active" });
  }, 30000);

  afterAll(async () => {
    if (courseId) await admin.from("courses").delete().eq("id", courseId);
    if (userA) await deleteUser(admin, userA.userId);
  });

  it("returns previousResponse: null for every exercise before anything is attempted", async () => {
    const detail = await getLessonDetail(userA.client, lessonId, userA.userId);
    expect(detail.exercises.map((e) => e.previousResponse)).toEqual([null, null, null]);
  });

  it("returns the recorded response for an attempted exercise, and still null for the rest -- reconstructing exactly where the learner left off", async () => {
    await recordAttempt(userA.client, {
      userId: userA.userId,
      exerciseId: exerciseOneId,
      response: { index: 0 },
      isCorrect: true,
      score: 10,
      gradedBy: "auto",
    });

    const detail = await getLessonDetail(userA.client, lessonId, userA.userId);
    const byId = Object.fromEntries(detail.exercises.map((e) => [e.id, e.previousResponse]));
    expect(byId[exerciseOneId]).toEqual({ index: 0 });
    expect(byId[exerciseTwoId]).toBeNull();
    expect(byId[exerciseThreeId]).toBeNull();
  });

  it("returns the latest response when an exercise was attempted more than once (a retry)", async () => {
    await recordAttempt(userA.client, {
      userId: userA.userId,
      exerciseId: exerciseOneId,
      response: { index: 1 },
      isCorrect: false,
      score: 0,
      gradedBy: "auto",
    });

    const detail = await getLessonDetail(userA.client, lessonId, userA.userId);
    const byId = Object.fromEntries(detail.exercises.map((e) => [e.id, e.previousResponse]));
    expect(byId[exerciseOneId]).toEqual({ index: 1 }); // the later attempt, not the first one
  });
});
