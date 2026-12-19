import { describe, it, expect } from "vitest";
import { getLessonDisplayStatus, isLessonMastered, LESSON_DISPLAY_STATUS } from "@/lib/lesson-status";

// Regression test for the confirmed production bug: a learner who scored
// 53% on a lesson still saw it marked "completed". status='completed'
// only means every required activity was attempted; is_mastered is what
// actually says whether the learner passed. These two must never be
// conflated again.
describe("getLessonDisplayStatus", () => {
  it("is not_started with no progress row at all", () => {
    expect(getLessonDisplayStatus(null)).toBe(LESSON_DISPLAY_STATUS.NOT_STARTED);
    expect(getLessonDisplayStatus(undefined)).toBe(LESSON_DISPLAY_STATUS.NOT_STARTED);
    expect(getLessonDisplayStatus({ status: "not_started" })).toBe(LESSON_DISPLAY_STATUS.NOT_STARTED);
  });

  it("is in_progress when some but not all required activities are done", () => {
    expect(getLessonDisplayStatus({ status: "in_progress", is_mastered: false })).toBe(
      LESSON_DISPLAY_STATUS.IN_PROGRESS
    );
  });

  it("is needs_practice -- never mastered -- when completed with a score below threshold (the 53% bug)", () => {
    expect(
      getLessonDisplayStatus({ status: "completed", is_mastered: false, objective_score: 53 })
    ).toBe(LESSON_DISPLAY_STATUS.NEEDS_PRACTICE);
    expect(isLessonMastered({ status: "completed", is_mastered: false, objective_score: 53 })).toBe(false);
  });

  it("is mastered only when completed AND is_mastered", () => {
    expect(
      getLessonDisplayStatus({ status: "completed", is_mastered: true, objective_score: 100 })
    ).toBe(LESSON_DISPLAY_STATUS.MASTERED);
    expect(isLessonMastered({ status: "completed", is_mastered: true, objective_score: 100 })).toBe(true);
  });

  it("is needs_practice, not mastered, exactly at a sub-threshold boundary like 79%", () => {
    expect(getLessonDisplayStatus({ status: "completed", is_mastered: false, objective_score: 79 })).toBe(
      LESSON_DISPLAY_STATUS.NEEDS_PRACTICE
    );
  });

  it("is mastered at exactly the passing threshold", () => {
    expect(getLessonDisplayStatus({ status: "completed", is_mastered: true, objective_score: 80 })).toBe(
      LESSON_DISPLAY_STATUS.MASTERED
    );
  });
});
