import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { adminClient, createSignedInUser, deleteUser, hasTestCredentials } from "./helpers";

// InformationGapTask (exercise-runner.jsx) only ever rendered the chosen
// partner's card in the DOM -- it never put the other partner's card in
// the React tree. But before this migration, the plain `exercises` row
// policy ("published visible to authenticated") let ANY authenticated
// caller read the exercise's full `content` jsonb directly, both cards
// included, regardless of role or even without picking one -- e.g. via
// the REST API or a browser's network tab, bypassing the UI entirely.
// This tests the real fix (00039_information_gap_data_boundary.sql):
// get_lesson_exercise_content() and choose_information_gap_role() are
// the only path the client now uses to read an information-gap
// exercise's content, and they filter it server-side, before it ever
// leaves Postgres -- not a client-side convention.

const skip = !hasTestCredentials();
if (skip) {
  console.warn("Skipping information-gap-data-boundary integration tests: no .env.test.local found.");
}

const infoGapContent = (suffix) => ({
  taskType: "information_gap",
  instructions: "shared instructions",
  partnerA: { label: `A card ${suffix}`, schedule: { Montag: `secret A ${suffix}` } },
  partnerB: { label: `B card ${suffix}`, schedule: { Montag: `secret B ${suffix}` } },
  sharedGoal: "shared goal text",
  modelDialogue: `A: secret A line ${suffix}\nB: secret B line ${suffix}`,
  modelDialogueEn: `A: secret A line (en) ${suffix}\nB: secret B line (en) ${suffix}`,
  rubric: ["criterion one"],
});

describe.skipIf(skip)("Information-gap content is filtered at the database, not just the DOM", () => {
  const admin = adminClient();
  let userA, userB;
  let courseId, lessonId, infoGapExerciseId, aloneExerciseId, plainExerciseId;

  beforeAll(async () => {
    userA = await createSignedInUser(admin, { displayName: "Info Gap Tester A" });
    userB = await createSignedInUser(admin, { displayName: "Info Gap Tester B" });

    const { data: level, error: levelError } = await admin.from("cefr_levels").select("id").eq("code", "A1").single();
    if (levelError) throw levelError;

    const { data: course, error: courseError } = await admin
      .from("courses")
      .insert({ cefr_level_id: level.id, title: "Info Gap Boundary Test Course", status: "published" })
      .select()
      .single();
    if (courseError) throw courseError;
    courseId = course.id;

    const { data: mod, error: moduleError } = await admin
      .from("modules")
      .insert({ course_id: courseId, title: "Info Gap Boundary Test Module", week_number: 47, status: "published" })
      .select()
      .single();
    if (moduleError) throw moduleError;

    const { data: lesson, error: lessonError } = await admin
      .from("lessons")
      .insert({ module_id: mod.id, title: "Info Gap Boundary Test Lesson", sort_order: 1, status: "published", estimated_minutes: 20 })
      .select()
      .single();
    if (lessonError) throw lessonError;
    lessonId = lesson.id;

    const insertExercise = (sortOrder, overrides) =>
      admin
        .from("exercises")
        .insert({
          lesson_id: lessonId,
          skill: "speaking",
          type: "speaking_prompt",
          stage: "guided_practice",
          prompt: `Test exercise ${sortOrder}`,
          points: 15,
          sort_order: sortOrder,
          status: "published",
          ...overrides,
        })
        .select()
        .single();

    const { data: infoGapExercise, error: infoGapError } = await insertExercise(1, { content: infoGapContent("main") });
    if (infoGapError) throw infoGapError;
    infoGapExerciseId = infoGapExercise.id;

    const { data: aloneExercise, error: aloneError } = await insertExercise(2, { content: infoGapContent("alone") });
    if (aloneError) throw aloneError;
    aloneExerciseId = aloneExercise.id;

    const { data: plainExercise, error: plainError } = await insertExercise(3, {
      type: "multiple_choice",
      content: { options: ["a", "b"] },
      correct_answer: { index: 0 },
    });
    if (plainError) throw plainError;
    plainExerciseId = plainExercise.id;
  }, 30000);

  afterAll(async () => {
    if (courseId) await admin.from("courses").delete().eq("id", courseId);
    if (userA) await deleteUser(admin, userA.userId);
    if (userB) await deleteUser(admin, userB.userId);
  });

  it("strips both partner cards and the model dialogue before any role is chosen", async () => {
    const { data, error } = await userA.client.rpc("get_lesson_exercise_content", { p_lesson_id: lessonId });
    expect(error).toBeNull();
    const row = data.find((r) => r.exercise_id === infoGapExerciseId);
    expect(row.content.partnerA).toBeUndefined();
    expect(row.content.partnerB).toBeUndefined();
    expect(row.content.modelDialogue).toBeUndefined();
    expect(row.content.instructions).toBe("shared instructions");
    expect(row.content.sharedGoal).toBe("shared goal text");
  });

  it("returns only the caller's own card after choosing a role -- not the other partner's, at the data layer", async () => {
    const { data: chosen, error: chooseError } = await userA.client.rpc("choose_information_gap_role", {
      p_exercise_id: infoGapExerciseId,
      p_role: "A",
    });
    expect(chooseError).toBeNull();
    expect(chosen.partnerA.label).toBe("A card main");
    expect(chosen.partnerB).toBeUndefined();
    expect(chosen.modelDialogue).toBeUndefined();

    // The fix this test exists for: fetching the lesson's exercise
    // content again afterward must return the SAME filtered shape as the
    // RPC's own return value -- there is no second, unfiltered path to
    // this data for userA now that a role is on file.
    const { data: refetched } = await userA.client.rpc("get_lesson_exercise_content", { p_lesson_id: lessonId });
    const row = refetched.find((r) => r.exercise_id === infoGapExerciseId);
    expect(row.content.partnerA.label).toBe("A card main");
    expect(row.content.partnerB).toBeUndefined();
  });

  it("a different user choosing the other role never receives the first user's card", async () => {
    const { data: chosen } = await userB.client.rpc("choose_information_gap_role", {
      p_exercise_id: infoGapExerciseId,
      p_role: "B",
    });
    expect(chosen.partnerB.label).toBe("B card main");
    expect(chosen.partnerA).toBeUndefined();
    expect(chosen.modelDialogue).toBeUndefined();
  });

  it("role choice is sticky: a second call with a different role is a no-op, not a switch, and RLS blocks a direct change too", async () => {
    // userA already chose "A" on infoGapExerciseId in an earlier test.
    const { data: attemptSwitch, error } = await userA.client.rpc("choose_information_gap_role", {
      p_exercise_id: infoGapExerciseId,
      p_role: "B",
    });
    expect(error).toBeNull();
    // Still filtered as role A, not B -- the requested switch was ignored.
    expect(attemptSwitch.partnerA.label).toBe("A card main");
    expect(attemptSwitch.partnerB).toBeUndefined();

    // RLS itself blocks a direct update/delete attempt, independent of
    // the function's own stickiness -- defense in depth, not just the
    // function being polite. There is no UPDATE grant at all for
    // `authenticated`, so that one surfaces as an outright permission
    // error. DELETE *is* granted to `authenticated` (admins need it, and
    // admins are also `authenticated` at the Postgres-role level -- see
    // the migration's own comment), so a non-admin's delete attempt
    // isn't a privilege error, it's the "admin can delete" RLS policy
    // matching zero rows for a non-admin caller: the call succeeds but
    // silently deletes nothing, which is confirmed below by re-reading
    // the row.
    const { error: updateError } = await userA.client
      .from("information_gap_roles")
      .update({ role: "B" })
      .eq("exercise_id", infoGapExerciseId);
    expect(updateError).not.toBeNull();

    await userA.client.from("information_gap_roles").delete().eq("exercise_id", infoGapExerciseId);
    const { data: stillThere } = await userA.client
      .from("information_gap_roles")
      .select("role")
      .eq("exercise_id", infoGapExerciseId)
      .single();
    expect(stillThere.role).toBe("A");
  });

  it("solo practice ('alone') gets the full content, including the model dialogue", async () => {
    const { data: chosen, error } = await userA.client.rpc("choose_information_gap_role", {
      p_exercise_id: aloneExerciseId,
      p_role: "alone",
    });
    expect(error).toBeNull();
    expect(chosen.partnerA.label).toBe("A card alone");
    expect(chosen.partnerB.label).toBe("B card alone");
    expect(chosen.modelDialogue).toBe("A: secret A line alone\nB: secret B line alone");
  });

  it("rejects choosing a role for an exercise that is not an information-gap task", async () => {
    const { error } = await userA.client.rpc("choose_information_gap_role", {
      p_exercise_id: plainExerciseId,
      p_role: "A",
    });
    expect(error).not.toBeNull();
  });

  it("leaves every non-information-gap exercise's content completely unfiltered", async () => {
    const { data, error } = await userA.client.rpc("get_lesson_exercise_content", { p_lesson_id: lessonId });
    expect(error).toBeNull();
    const row = data.find((r) => r.exercise_id === plainExerciseId);
    expect(row.content).toEqual({ options: ["a", "b"] });
    expect(row.correct_answer).toEqual({ index: 0 });
  });
});
