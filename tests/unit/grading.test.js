import { describe, it, expect } from "vitest";
import { gradeExercise } from "@/lib/grading";

describe("gradeExercise", () => {
  it("grades multiple_choice correctly", () => {
    const exercise = { type: "multiple_choice", points: 10, correct_answer: { index: 1 } };
    expect(gradeExercise(exercise, { index: 1 })).toMatchObject({ isCorrect: true, score: 10 });
    expect(gradeExercise(exercise, { index: 0 })).toMatchObject({ isCorrect: false, score: 0 });
  });

  it("grades fill_blank case-insensitively and trims whitespace", () => {
    const exercise = { type: "fill_blank", points: 10, correct_answer: { accepted: ["heiße"] } };
    expect(gradeExercise(exercise, { text: "komme" })).toMatchObject({ isCorrect: false });
    expect(gradeExercise(exercise, { text: "  Heiße  " })).toMatchObject({ isCorrect: true, score: 10 });
    expect(gradeExercise(exercise, { text: "HEISSE" })).toMatchObject({ isCorrect: false });
  });

  it("grades sentence_order by normalized sentence match", () => {
    const exercise = { type: "sentence_order", points: 10, correct_answer: { sentence: "Hallo, ich heiße Anna." } };
    expect(gradeExercise(exercise, { sentence: "Hallo, ich heiße Anna." })).toMatchObject({ isCorrect: true });
    expect(gradeExercise(exercise, { sentence: "heiße ich Hallo, Anna." })).toMatchObject({ isCorrect: false });
  });

  it("grades comprehension exercises proportionally", () => {
    const exercise = {
      type: "reading_comprehension",
      points: 10,
      content: { questions: [{ answerIndex: 0 }, { answerIndex: 1 }] },
    };
    const result = gradeExercise(exercise, { answers: [0, 0] });
    expect(result.correctCount).toBe(1);
    expect(result.score).toBe(5);
    expect(result.isCorrect).toBe(false);

    const perfect = gradeExercise(exercise, { answers: [0, 1] });
    expect(perfect.isCorrect).toBe(true);
    expect(perfect.score).toBe(10);
  });

  it("treats writing/speaking prompts as non-auto-gradable", () => {
    const exercise = { type: "writing_prompt", points: 15 };
    const result = gradeExercise(exercise, { text: "...", selfScore: 12 });
    expect(result.gradable).toBe(false);
    expect(result.isCorrect).toBeNull();
    expect(result.score).toBe(12);
  });

  it("treats explanation (teach/demonstrate content) as non-gradable with zero max score", () => {
    const exercise = { type: "explanation", points: 0 };
    const result = gradeExercise(exercise, { viewed: true });
    expect(result.gradable).toBe(false);
    expect(result.isCorrect).toBeNull();
    expect(result.score).toBeNull();
    expect(result.maxScore).toBe(0);
  });
});
