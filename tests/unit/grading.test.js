import { describe, it, expect } from "vitest";
import { gradeExercise, correctAnswerText } from "@/lib/grading";

describe("gradeExercise", () => {
  it("grades multiple_choice correctly and tags it auto-graded", () => {
    const exercise = { type: "multiple_choice", points: 10, correct_answer: { index: 1 } };
    expect(gradeExercise(exercise, { index: 1 })).toMatchObject({ isCorrect: true, score: 10, assessmentMethod: "auto" });
    expect(gradeExercise(exercise, { index: 0 })).toMatchObject({ isCorrect: false, score: 0 });
  });

  it("grades fill_blank case-insensitively and trims whitespace", () => {
    const exercise = { type: "fill_blank", points: 10, correct_answer: { accepted: ["heiße"] } };
    expect(gradeExercise(exercise, { text: "komme" })).toMatchObject({ isCorrect: false });
    expect(gradeExercise(exercise, { text: "  Heiße  " })).toMatchObject({ isCorrect: true, score: 10 });
    expect(gradeExercise(exercise, { text: "HEISSE" })).toMatchObject({ isCorrect: false });
  });

  it("accepts an ASCII keyboard-substitution spelling only when the exercise's own accepted list includes it", () => {
    // Exercise-specific, not a blanket umlaut/ß substitution rule (see
    // docs/CURRICULUM.md): an author adds the alternate spelling to
    // `accepted` only where it can't collide with a distinct German word.
    const withAlternate = { type: "fill_blank", points: 10, correct_answer: { accepted: ["möchte", "moechte"] } };
    expect(gradeExercise(withAlternate, { text: "moechte" })).toMatchObject({ isCorrect: true });
    expect(gradeExercise(withAlternate, { text: "MOECHTE" })).toMatchObject({ isCorrect: true });

    const withoutAlternate = { type: "fill_blank", points: 10, correct_answer: { accepted: ["heiße"] } };
    expect(gradeExercise(withoutAlternate, { text: "heisse" })).toMatchObject({ isCorrect: false });
  });

  it("grades sentence_order by normalized sentence match", () => {
    const exercise = { type: "sentence_order", points: 10, correct_answer: { sentence: "Hallo, ich heiße Anna." } };
    expect(gradeExercise(exercise, { sentence: "Hallo, ich heiße Anna." })).toMatchObject({ isCorrect: true });
    expect(gradeExercise(exercise, { sentence: "heiße ich Hallo, Anna." })).toMatchObject({ isCorrect: false });
  });

  it("grades comprehension exercises proportionally and returns a per-question breakdown", () => {
    const exercise = {
      type: "reading_comprehension",
      points: 10,
      content: { questions: [{ answerIndex: 0 }, { answerIndex: 1 }] },
    };
    const result = gradeExercise(exercise, { answers: [0, 0] });
    expect(result.correctCount).toBe(1);
    expect(result.score).toBe(5);
    expect(result.isCorrect).toBe(false);
    expect(result.perQuestion).toEqual([
      { isCorrect: true, correctIndex: 0 },
      { isCorrect: false, correctIndex: 1 },
    ]);

    const perfect = gradeExercise(exercise, { answers: [0, 1] });
    expect(perfect.isCorrect).toBe(true);
    expect(perfect.score).toBe(10);
  });

  it("scores writing/speaking prompts from rubric-criteria self-assessment, not a bare 1-5 number", () => {
    const exercise = { type: "writing_prompt", points: 15 };
    const result = gradeExercise(exercise, {
      text: "...",
      assessment: { criteria: [{ label: "a", met: true }, { label: "b", met: true }, { label: "c", met: false }, { label: "d", met: false }] },
    });
    expect(result.gradable).toBe(false);
    expect(result.isCorrect).toBeNull();
    expect(result.score).toBe(8); // 2/4 criteria met, rounded
    expect(result.assessmentMethod).toBe("self");
  });

  it("tags a speaking prompt assessed by a roleplay partner as 'partner', not 'self'", () => {
    const exercise = { type: "speaking_prompt", points: 10 };
    const result = gradeExercise(exercise, {
      method: "partner",
      assessment: { criteria: [{ label: "a", met: true }] },
    });
    expect(result.assessmentMethod).toBe("partner");
    expect(result.score).toBe(10);
  });

  it("returns a null score (not a misleading 0) when no rubric criteria were given", () => {
    const exercise = { type: "writing_prompt", points: 15 };
    const result = gradeExercise(exercise, { text: "..." });
    expect(result.score).toBeNull();
  });

  it("treats flashcard_set and explanation (teach/demonstrate content) as completion-only with zero max score", () => {
    for (const type of ["flashcard_set", "explanation"]) {
      const exercise = { type, points: 0 };
      const result = gradeExercise(exercise, { viewed: true });
      expect(result.gradable).toBe(false);
      expect(result.isCorrect).toBeNull();
      expect(result.score).toBeNull();
      expect(result.maxScore).toBe(0);
      expect(result.assessmentMethod).toBe("completion");
    }
  });
});

describe("correctAnswerText", () => {
  it("looks up the option text for multiple_choice, never leaving it blank", () => {
    const exercise = { type: "multiple_choice", content: { options: ["Hallo", "Tschüss"] }, correct_answer: { index: 1 } };
    expect(correctAnswerText(exercise)).toBe("Tschüss");
  });

  it("falls back to the sentence/accepted answer for the other objective types", () => {
    expect(correctAnswerText({ type: "sentence_order", correct_answer: { sentence: "Guten Tag." } })).toBe("Guten Tag.");
    expect(correctAnswerText({ type: "fill_blank", correct_answer: { accepted: ["ist", "sind"] } })).toBe("ist");
  });

  it("returns an empty string for comprehension types, which show a per-question breakdown instead", () => {
    expect(correctAnswerText({ type: "reading_comprehension" })).toBe("");
  });
});
