import { describe, it, expect } from "vitest";
import { summarizeAttempt, pickAttempts, clampSelfScore, normalizeAnswer } from "@/lib/assessment-summary";

const q = (id, sort, grading_mode = "auto", content = {}, max_score = 10) => ({ id, sort_order: sort, grading_mode, content, max_score });

describe("summarizeAttempt", () => {
  const questions = [
    q("a", 1, "auto", { review_unit: 1 }),
    q("b", 2, "auto", { review_unit: 3 }),
    q("c", 3, "auto", { review_unit: 3 }),
    q("s", 4, "self"),
    q("late", 5, "auto", { added_on: "2026-12-26", review_unit: 17 }),
  ];
  const attempt = { submitted_at: "2026-12-01T10:00:00Z" };

  it("computes a percentage over auto-graded questions only and keeps self-scores separate", () => {
    const answers = [
      { question_id: "a", score: 10 },
      { question_id: "b", score: 0 },
      { question_id: "s", score: 9 },
    ];
    const s = summarizeAttempt(questions, answers, attempt);
    expect(s.auto).toMatchObject({ correct: 1, total: 3, earned: 10, possible: 30, unanswered: 1, percent: 33 });
    expect(s.self).toMatchObject({ earned: 9, possible: 10, answered: 1 });
    expect(s.items.map((i) => i.status)).toEqual(["correct", "incorrect", "unanswered", "self_assessed", "added_later"]);
  });

  it("does not count questions added after submission against a historical attempt", () => {
    const s = summarizeAttempt(questions, [], attempt);
    expect(s.auto.total).toBe(3);
    expect(s.reviewUnits).toEqual([1, 3]);
  });

  it("counts newly added questions for attempts submitted after they existed", () => {
    const s = summarizeAttempt(questions, [], { submitted_at: "2027-01-02T00:00:00Z" });
    expect(s.auto.total).toBe(4);
    expect(s.reviewUnits).toEqual([1, 3, 17]);
  });

  it("gives no percentage when nothing is auto-graded", () => {
    expect(summarizeAttempt([q("s", 1, "self")], [], attempt).auto.percent).toBeNull();
  });
});

describe("pickAttempts", () => {
  it("prefers the in-progress retake and finds the latest graded attempt", () => {
    const r = pickAttempts([
      { id: 1, status: "graded", submitted_at: "2026-01-01" },
      { id: 2, status: "graded", submitted_at: "2026-03-01" },
      { id: 3, status: "in_progress" },
    ]);
    expect(r.inProgress.id).toBe(3);
    expect(r.latestGraded.id).toBe(2);
    expect(r.gradedCount).toBe(2);
  });
});

describe("answer helpers", () => {
  it("clamps self-scores into range", () => {
    expect(clampSelfScore("15", 10)).toBe(10);
    expect(clampSelfScore("-3", 10)).toBe(0);
    expect(clampSelfScore("", 10)).toBeNull();
  });
  it("normalizes case and spacing only, not spelling", () => {
    expect(normalizeAnswer("  Gerne ")).toBe("gerne");
    expect(normalizeAnswer("heiße")).not.toBe(normalizeAnswer("heisse"));
  });
});
