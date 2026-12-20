import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { adminClient, createSignedInUser, deleteUser, hasTestCredentials } from "./helpers";
import { recordAttempt, syncCompetencyEvidenceForAttempt } from "@/lib/queries/curriculum";
import { scheduleCompetencyReview } from "@/lib/queries/competencies";
import { loadDueFlashcards, reviewFlashcard } from "@/lib/queries/vocabulary";

// Phase 5 of the redesign brief: "nothing yet generates or surfaces a
// competency/grammar flashcard in the practice UI" was a tracked gap --
// this confirms the actual data-layer functions the /learn and /practice
// pages call (scheduleCompetencyReview, loadDueFlashcards, reviewFlashcard)
// correctly turn a competency that has just reached 'demonstrated' into a
// reviewable, SM-2-scheduled flashcard, without re-deriving the status
// ladder itself (already covered by competency-evidence-wiring.test.js).

const skip = !hasTestCredentials();
if (skip) {
  console.warn("Skipping competency-flashcard-wiring integration tests: no .env.test.local found.");
}

describe.skipIf(skip)("Competency flashcard wiring (src/lib/queries/competencies.js + vocabulary.js)", () => {
  const admin = adminClient();
  let userA;
  let courseId, lessonId, competencyId;
  let exA, exB;

  beforeAll(async () => {
    userA = await createSignedInUser(admin, { displayName: "Flashcard Wiring Tester" });

    const { data: level, error: levelError } = await admin.from("cefr_levels").select("id").eq("code", "A1").single();
    if (levelError) throw levelError;

    const { data: course, error: courseError } = await admin
      .from("courses")
      .insert({ cefr_level_id: level.id, title: "Flashcard Wiring Test Course", status: "published" })
      .select()
      .single();
    if (courseError) throw courseError;
    courseId = course.id;

    const { data: mod, error: moduleError } = await admin
      .from("modules")
      .insert({ course_id: courseId, title: "Flashcard Wiring Test Module", week_number: 51, status: "published" })
      .select()
      .single();
    if (moduleError) throw moduleError;

    const { data: lesson, error: lessonError } = await admin
      .from("lessons")
      .insert({ module_id: mod.id, title: "Flashcard Wiring Test Lesson", status: "published" })
      .select()
      .single();
    if (lessonError) throw lessonError;
    lessonId = lesson.id;

    const { data: comp, error: compError } = await admin
      .from("competencies")
      .insert({
        cefr_level_id: level.id,
        code: `TEST-FC-${Date.now()}`,
        mode: "listening",
        title: "Test competency for flashcard scheduling",
        description: "Can do the test thing.",
      })
      .select()
      .single();
    if (compError) throw compError;
    competencyId = comp.id;

    const mkExercise = async (sortOrder, prompt) => {
      const { data, error } = await admin
        .from("exercises")
        .insert({
          lesson_id: lessonId,
          skill: "grammar",
          type: "multiple_choice",
          stage: "guided_practice",
          prompt,
          content: { question: prompt, options: ["a", "b"] },
          correct_answer: { index: 0 },
          points: 10,
          sort_order: sortOrder,
          status: "published",
        })
        .select()
        .single();
      if (error) throw error;
      return data.id;
    };
    exA = await mkExercise(1, "Test prompt A");
    exB = await mkExercise(2, "Test prompt B (distinct)");

    await admin.from("exercise_competencies").insert([
      { exercise_id: exA, competency_id: competencyId },
      { exercise_id: exB, competency_id: competencyId },
    ]);
  }, 30000);

  afterAll(async () => {
    if (courseId) await admin.from("courses").delete().eq("id", courseId);
    if (userA) await deleteUser(admin, userA.userId);
  });

  it("does not schedule a flashcard while the competency is only 'practiced'", async () => {
    const result = { gradable: true, isCorrect: true, score: 10, maxScore: 10, assessmentMethod: "auto" };
    const attempt = await recordAttempt(userA.client, {
      userId: userA.userId,
      exerciseId: exA,
      response: { index: 0 },
      isCorrect: true,
      score: 10,
      gradedBy: "auto",
    });
    const progressRows = await syncCompetencyEvidenceForAttempt(userA.client, {
      exercise: { exercise_competencies: [{ competency_id: competencyId }] },
      attempt,
      result,
    });
    expect(progressRows[0].status).toBe("practiced");

    await scheduleCompetencyReview(userA.client, userA.userId, progressRows);

    const { data: card } = await admin
      .from("flashcards")
      .select("id")
      .eq("user_id", userA.userId)
      .eq("competency_id", competencyId)
      .maybeSingle();
    expect(card).toBeNull();
  });

  it("schedules a competency flashcard the moment it reaches 'demonstrated', reviewable via the real practice-page queries", async () => {
    const result = { gradable: true, isCorrect: true, score: 10, maxScore: 10, assessmentMethod: "auto" };
    const attempt = await recordAttempt(userA.client, {
      userId: userA.userId,
      exerciseId: exB,
      response: { index: 0 },
      isCorrect: true,
      score: 10,
      gradedBy: "auto",
    });
    const progressRows = await syncCompetencyEvidenceForAttempt(userA.client, {
      exercise: { exercise_competencies: [{ competency_id: competencyId }] },
      attempt,
      result,
    });
    expect(progressRows[0].status).toBe("demonstrated");

    await scheduleCompetencyReview(userA.client, userA.userId, progressRows);

    const { data: card, error: cardError } = await admin
      .from("flashcards")
      .select("*")
      .eq("user_id", userA.userId)
      .eq("competency_id", competencyId)
      .single();
    if (cardError) throw cardError;
    expect(card.vocabulary_id).toBeNull();
    expect(new Date(card.due_at).getTime()).toBeLessThanOrEqual(Date.now());

    // Calling it again (e.g. the same competency reaching 'verified' later)
    // must not create a second row for the same (user, competency) pair.
    await scheduleCompetencyReview(userA.client, userA.userId, progressRows);
    const { data: allCards } = await admin
      .from("flashcards")
      .select("id")
      .eq("user_id", userA.userId)
      .eq("competency_id", competencyId);
    expect(allCards.length).toBe(1);

    // The real /practice page's own query must surface it, with the
    // competency relation populated and no vocabulary relation.
    const due = await loadDueFlashcards(userA.client, userA.userId);
    const dueCard = due.find((f) => f.competency_id === competencyId);
    expect(dueCard).toBeTruthy();
    expect(dueCard.vocabulary).toBeNull();
    expect(dueCard.competencies.title).toBe("Test competency for flashcard scheduling");

    // The real /practice page's review call must reschedule it like any
    // other flashcard, regardless of what it's reviewing.
    const next = await reviewFlashcard(userA.client, dueCard, "good");
    expect(next.repetitions).toBe(1);
    expect(new Date(next.dueAt).getTime()).toBeGreaterThan(Date.now());
  });
});
