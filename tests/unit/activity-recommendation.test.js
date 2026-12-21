import { describe, expect, it } from "vitest";
import { recommendActivity, selectPrerequisiteLesson } from "@/lib/planner";

describe("Session planning", () => {
  const lesson = { id: "next", title: "A conversation", estimated_minutes: 30 };
  it("selects a bounded review session for a short time budget", () => {
    const result = recommendActivity({ lesson, minutes: 15, dueCount: 80 });
    expect(result.href).toBe("/practice?minutes=15");
    expect(result.description).toContain("7 due cards");
  });
  it("prioritizes recurring difficulties even when a full lesson fits", () => {
    expect(recommendActivity({ lesson, minutes: 60, dueCount: 3,
      weakPatterns: [{ pattern: { title: "Word order" } }],
    }).title).toBe("Strengthen your foundations");
  });
  it("offers saved lesson progress when no review is due, and a progress destination after completion", () => {
    expect(recommendActivity({ lesson, minutes: 5 }).href).toBe("/learn?lesson=next");
    expect(recommendActivity({}).href).toBe("/progress");
  });
});

describe("Prerequisite recommendations", () => {
  const lessons = [{ id: "advanced" }, { id: "middle" }, { id: "foundation" }];
  const exercises = lessons.map((l) => ({ lesson_id: l.id, exercise_competencies: [{ competency_id: l.id }] }));
  const edges = [
    { competency_id: "advanced", prerequisite_id: "middle" },
    { competency_id: "middle", prerequisite_id: "foundation" },
  ];
  it("recommends the earliest missing foundation even when curriculum ordering differs", () => {
    expect(selectPrerequisiteLesson(lessons[0], lessons, exercises, [], edges).id).toBe("foundation");
  });
  it("accepts practiced foundations without requiring fabricated lesson mastery", () => {
    const progress = [{ competency_id: "middle", status: "practiced" }];
    expect(selectPrerequisiteLesson(lessons[0], lessons, exercises, progress, edges).id).toBe("advanced");
  });
  it("terminates safely with a malformed cycle", () => {
    const cyclic = [...edges, { competency_id: "foundation", prerequisite_id: "advanced" }];
    expect(selectPrerequisiteLesson(lessons[0], lessons, exercises, [], cyclic)).toBeTruthy();
  });
});
