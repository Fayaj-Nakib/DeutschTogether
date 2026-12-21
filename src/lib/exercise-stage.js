/**
 * Learner-facing labels for exercises.stage (00021_lesson_pedagogy_stages.sql:
 * 'teach', 'demonstrate', 'guided_practice', 'independent_practice',
 * 'assessment'). The column has existed since that migration and every
 * exercise has always carried a real value, but nothing in the UI ever read
 * it -- a lesson rendered as one undifferentiated list of exercises, with no
 * visible sense of "first you learn it, then you try it with help, then you
 * try it alone, then you're checked on it." This is the one place that turns
 * the stage value into what a learner sees, so every screen that groups or
 * labels by stage (currently just the Learn page's lesson runner) stays
 * consistent.
 *
 * Deliberately NOT used to decide whether an exercise is graded -- see the
 * comment on GradingBadge in exercise-runner.jsx for why stage and
 * gradedness are independent axes (a guided_practice multiple_choice is
 * graded exactly like an independent_practice one).
 */
export const EXERCISE_STAGE_ORDER = [
  "teach",
  "demonstrate",
  "guided_practice",
  "independent_practice",
  "assessment",
];

export const EXERCISE_STAGE_LABEL = {
  teach: "Learn",
  demonstrate: "See it in action",
  guided_practice: "Guided practice",
  independent_practice: "Your turn",
  assessment: "Check your understanding",
};

/** Short form for a compact stage tracker (chips/steps), vs. the fuller label above used as a section heading. */
export const EXERCISE_STAGE_SHORT_LABEL = {
  teach: "Learn",
  demonstrate: "Example",
  guided_practice: "Practice",
  independent_practice: "Your turn",
  assessment: "Check",
};

/** The ordered, deduplicated list of stages actually present among a lesson's exercises. */
export function stagesPresentIn(exercises) {
  const present = new Set((exercises ?? []).map((e) => e.stage).filter(Boolean));
  return EXERCISE_STAGE_ORDER.filter((s) => present.has(s));
}
