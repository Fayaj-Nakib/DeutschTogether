import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { adminClient, createSignedInUser, deleteUser, hasTestCredentials } from "./helpers";
import { recordAttempt, logMistake } from "@/lib/queries/curriculum";
import { scheduleGrammarPatternReview, getWeakGrammarPatterns, RECURRING_MISTAKE_THRESHOLD } from "@/lib/queries/grammar";
import { loadDueFlashcards } from "@/lib/queries/vocabulary";
import { loadDashboardData } from "@/lib/queries/dashboard";

// Validates the redesign brief's governing continuation message, item 3:
// "Design and implement grammar-pattern retention and targeted
// weak-concept remediation." 00040_grammar_patterns.sql added
// grammar_patterns/exercise_grammar_patterns and extended flashcards'
// subject_check; these tests confirm the two actual behaviors that schema
// exists to support, against a real local Supabase instance:
// (1) retention -- encountering an exercise tagged to a grammar pattern
// schedules that pattern into the same SM-2 flashcards queue vocabulary
// uses, the first time, and is idempotent after; (2) targeted remediation
// -- an unresolved mistake on a grammar-pattern-tagged exercise surfaces
// that pattern, aggregated by mistake count, with a link back to the
// lesson that caused it.

const skip = !hasTestCredentials();
if (skip) {
  console.warn("Skipping grammar-pattern-retention integration tests: no .env.test.local found.");
}

describe.skipIf(skip)("Grammar-pattern retention and weak-concept remediation", () => {
  const admin = adminClient();
  let userA;
  let courseId, lessonId;
  let patternId, patternCode;
  let taggedExerciseId, untaggedExerciseId;

  beforeAll(async () => {
    userA = await createSignedInUser(admin, { displayName: "Grammar Pattern Tester" });

    const { data: level } = await admin.from("cefr_levels").select("id").eq("code", "A1").single();

    const { data: pattern, error: patternError } = await admin
      .from("grammar_patterns")
      .insert({
        cefr_level_id: level.id,
        code: `TEST-GP-${Date.now()}`,
        title: "Test separable verb pattern",
        description: "Test rule.",
        example_de: "Ich stehe auf.",
        example_en: "I get up.",
      })
      .select()
      .single();
    if (patternError) throw patternError;
    patternId = pattern.id;
    patternCode = pattern.code;

    const { data: course } = await admin
      .from("courses")
      .insert({ cefr_level_id: level.id, title: "Grammar Pattern Test Course", status: "published" })
      .select()
      .single();
    courseId = course.id;

    const { data: mod } = await admin
      .from("modules")
      .insert({ course_id: courseId, title: "Grammar Pattern Test Module", week_number: 50, status: "published" })
      .select()
      .single();

    const { data: lesson } = await admin
      .from("lessons")
      .insert({ module_id: mod.id, title: "Grammar Pattern Test Lesson", sort_order: 1, status: "published" })
      .select()
      .single();
    lessonId = lesson.id;

    const mkExercise = async (sortOrder) => {
      const { data } = await admin
        .from("exercises")
        .insert({
          lesson_id: lessonId,
          skill: "grammar",
          type: "fill_blank",
          stage: "guided_practice",
          prompt: `Komplettiere ${sortOrder}`,
          content: { sentence: "Ich ___ auf.", hint: "aufstehen" },
          correct_answer: { accepted: ["stehe"] },
          points: 10,
          sort_order: sortOrder,
          status: "published",
        })
        .select()
        .single();
      return data.id;
    };

    taggedExerciseId = await mkExercise(1);
    untaggedExerciseId = await mkExercise(2);
    await admin.from("exercise_grammar_patterns").insert({ exercise_id: taggedExerciseId, grammar_pattern_id: patternId });

    await admin.from("enrollments").insert({ user_id: userA.userId, course_id: courseId, status: "active" });
  }, 30000);

  afterAll(async () => {
    if (courseId) await admin.from("courses").delete().eq("id", courseId);
    if (patternId) await admin.from("grammar_patterns").delete().eq("id", patternId);
    if (userA) await deleteUser(admin, userA.userId);
  });

  it("schedules a grammar pattern into the flashcards queue the first time it's encountered, and is idempotent after", async () => {
    const exercise = {
      id: taggedExerciseId,
      exercise_grammar_patterns: [{ grammar_pattern_id: patternId }],
    };

    await scheduleGrammarPatternReview(userA.client, userA.userId, exercise);

    const { data: cards, error } = await admin
      .from("flashcards")
      .select("id, vocabulary_id, competency_id, grammar_pattern_id, due_at")
      .eq("user_id", userA.userId)
      .eq("grammar_pattern_id", patternId);
    expect(error).toBeNull();
    expect(cards).toHaveLength(1);
    expect(cards[0].vocabulary_id).toBeNull();
    expect(cards[0].competency_id).toBeNull();

    // Calling it again (e.g. the learner re-encounters the same pattern in
    // a later lesson) must not create a second card or error -- same
    // ignoreDuplicates upsert convention as addVocabularyToFlashcards.
    await scheduleGrammarPatternReview(userA.client, userA.userId, exercise);
    const { data: cardsAfter } = await admin
      .from("flashcards")
      .select("id")
      .eq("user_id", userA.userId)
      .eq("grammar_pattern_id", patternId);
    expect(cardsAfter).toHaveLength(1);
  });

  it("does nothing for an exercise with no grammar-pattern tags", async () => {
    await scheduleGrammarPatternReview(userA.client, userA.userId, { id: untaggedExerciseId, exercise_grammar_patterns: [] });
    const { data: cards } = await admin.from("flashcards").select("id").eq("user_id", userA.userId).is("vocabulary_id", null).is(
      "competency_id",
      null
    );
    // Only the one card from the previous test, nothing extra from this
    // untagged exercise.
    expect(cards).toHaveLength(1);
  });

  it("surfaces a weak grammar pattern once an unresolved mistake is logged against its tagged exercise, with a link back to the lesson", async () => {
    await recordAttempt(userA.client, {
      userId: userA.userId,
      exerciseId: taggedExerciseId,
      response: { value: "wrong" },
      isCorrect: false,
      score: 0,
      gradedBy: "auto",
    });
    await logMistake(userA.client, {
      userId: userA.userId,
      exerciseId: taggedExerciseId,
      skillArea: "grammar",
      description: "Komplettiere 1",
    });

    const weak = await getWeakGrammarPatterns(userA.client, userA.userId);
    expect(weak).toHaveLength(1);
    expect(weak[0].pattern.code).toBe(patternCode);
    expect(weak[0].mistakeCount).toBe(1);
    expect(weak[0].lesson.id).toBe(lessonId);
  });

  it("does not surface a mistake logged against an exercise with no grammar-pattern tag", async () => {
    await recordAttempt(userA.client, {
      userId: userA.userId,
      exerciseId: untaggedExerciseId,
      response: { value: "wrong" },
      isCorrect: false,
      score: 0,
      gradedBy: "auto",
    });
    await logMistake(userA.client, {
      userId: userA.userId,
      exerciseId: untaggedExerciseId,
      skillArea: "grammar",
      description: "Komplettiere 2",
    });

    const weak = await getWeakGrammarPatterns(userA.client, userA.userId);
    // Still just the one pattern from the tagged exercise -- the untagged
    // exercise's mistake contributes nothing.
    expect(weak).toHaveLength(1);
    expect(weak[0].mistakeCount).toBe(1);
  });

  it("no longer surfaces a pattern once its only mistake is resolved", async () => {
    await admin.from("mistake_logs").update({ resolved: true }).eq("user_id", userA.userId).eq("exercise_id", taggedExerciseId);

    const weak = await getWeakGrammarPatterns(userA.client, userA.userId);
    expect(weak).toHaveLength(0);
  });

  // Planner improvements (governing continuation message's numbered item
  // 2): "automatic targeted remediation" must actually reach the daily
  // planner's own surface (the dashboard), not just the Progress page a
  // learner has to go looking for -- and only once a mistake has genuinely
  // recurred, not on the first slip.
  it("only surfaces a dashboard remediation entry once the same pattern's mistakes reach the recurring threshold", async () => {
    await recordAttempt(userA.client, {
      userId: userA.userId,
      exerciseId: taggedExerciseId,
      response: { value: "wrong again" },
      isCorrect: false,
      score: 0,
      gradedBy: "auto",
    });
    await logMistake(userA.client, {
      userId: userA.userId,
      exerciseId: taggedExerciseId,
      skillArea: "grammar",
      description: "Komplettiere 1, retried",
    });

    expect(RECURRING_MISTAKE_THRESHOLD).toBe(2);
    const afterOne = await loadDashboardData(userA.client, userA.userId, "UTC");
    expect(afterOne.remediationGrammarPatterns).toHaveLength(0);

    await recordAttempt(userA.client, {
      userId: userA.userId,
      exerciseId: taggedExerciseId,
      response: { value: "wrong a third time" },
      isCorrect: false,
      score: 0,
      gradedBy: "auto",
    });
    await logMistake(userA.client, {
      userId: userA.userId,
      exerciseId: taggedExerciseId,
      skillArea: "grammar",
      description: "Komplettiere 1, retried again",
    });

    const afterTwo = await loadDashboardData(userA.client, userA.userId, "UTC");
    expect(afterTwo.remediationGrammarPatterns).toHaveLength(1);
    expect(afterTwo.remediationGrammarPatterns[0].pattern.code).toBe(patternCode);
    expect(afterTwo.remediationGrammarPatterns[0].mistakeCount).toBe(2);
  });

  it("prioritizes a recurring grammar-pattern flashcard over an older-due vocabulary card in the practice queue", async () => {
    const { data: lang } = await admin.from("languages").select("id").eq("code", "de").single();
    const { data: vocab } = await admin
      .from("vocabulary")
      .insert({ language_id: lang.id, german_word: "die Prioritätstest", english_meaning: "the priority test", is_custom: false })
      .select()
      .single();

    // Due a full day before the grammar-pattern card (scheduled at the
    // top of this file, so already due "now" by this point) -- without
    // priority reordering, due_at ascending would put this first.
    const { error: cardError } = await admin.from("flashcards").upsert(
      { user_id: userA.userId, vocabulary_id: vocab.id, due_at: new Date(Date.now() - 86400000).toISOString() },
      { onConflict: "user_id,vocabulary_id" }
    );
    expect(cardError).toBeNull();

    const weak = await getWeakGrammarPatterns(userA.client, userA.userId);
    const priorityIds = weak.filter((p) => p.mistakeCount >= RECURRING_MISTAKE_THRESHOLD).map((p) => p.pattern.id);
    expect(priorityIds).toContain(patternId);

    const withoutPriority = await loadDueFlashcards(userA.client, userA.userId, 20, []);
    expect(withoutPriority[0].vocabulary_id).toBe(vocab.id); // due_at order, unprioritized

    const withPriority = await loadDueFlashcards(userA.client, userA.userId, 20, priorityIds);
    expect(withPriority[0].grammar_pattern_id).toBe(patternId); // reordered to the front despite its later due_at
    const shortSession = await loadDueFlashcards(userA.client, userA.userId, 1, priorityIds);
    expect(shortSession).toHaveLength(1);
    expect(shortSession[0].grammar_pattern_id).toBe(patternId);
  });
});
