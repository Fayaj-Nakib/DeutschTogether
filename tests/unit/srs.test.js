import { describe, it, expect } from "vitest";
import { computeNextReview, isDue } from "@/lib/srs";

describe("computeNextReview (SM-2 variant)", () => {
  it("resets repetitions and schedules a short retry on 'again'", () => {
    const result = computeNextReview({ repetitions: 3, easeFactor: 2.5, intervalDays: 10 }, "again");
    expect(result.repetitions).toBe(0);
    expect(result.intervalDays).toBeLessThan(1);
    expect(result.easeFactor).toBeLessThan(2.5);
  });

  it("schedules 1 day then 6 days for the first two successful reviews", () => {
    const first = computeNextReview({ repetitions: 0, easeFactor: 2.5, intervalDays: 0 }, "good");
    expect(first.repetitions).toBe(1);
    expect(first.intervalDays).toBe(1);

    const second = computeNextReview(
      { repetitions: first.repetitions, easeFactor: first.easeFactor, intervalDays: first.intervalDays },
      "good"
    );
    expect(second.repetitions).toBe(2);
    expect(second.intervalDays).toBe(6);
  });

  it("grows the interval by the ease factor from the third review onward", () => {
    const card = { repetitions: 2, easeFactor: 2.5, intervalDays: 6 };
    const third = computeNextReview(card, "good");
    expect(third.repetitions).toBe(3);
    expect(third.intervalDays).toBeCloseTo(6 * 2.5, 1);
  });

  it("never drops the ease factor below 1.3", () => {
    let card = { repetitions: 5, easeFactor: 1.35, intervalDays: 20 };
    for (let i = 0; i < 5; i++) {
      card = computeNextReview(card, "again");
    }
    expect(card.easeFactor).toBeGreaterThanOrEqual(1.3);
  });

  it("'easy' gives a longer interval than 'good' from the same state", () => {
    const base = { repetitions: 2, easeFactor: 2.5, intervalDays: 6 };
    const good = computeNextReview(base, "good");
    const easy = computeNextReview(base, "easy");
    expect(easy.intervalDays).toBeGreaterThan(good.intervalDays);
  });

  it("'hard' gives a shorter interval than 'good' from the same state", () => {
    const base = { repetitions: 2, easeFactor: 2.5, intervalDays: 6 };
    const good = computeNextReview(base, "good");
    const hard = computeNextReview(base, "hard");
    expect(hard.intervalDays).toBeLessThan(good.intervalDays);
  });

  it("throws on an unknown rating", () => {
    expect(() => computeNextReview({ repetitions: 0, easeFactor: 2.5, intervalDays: 0 }, "terrible")).toThrow();
  });
});

describe("isDue", () => {
  it("is true for a due date in the past", () => {
    expect(isDue(new Date(Date.now() - 1000).toISOString())).toBe(true);
  });
  it("is false for a due date in the future", () => {
    expect(isDue(new Date(Date.now() + 100000).toISOString())).toBe(false);
  });
});
