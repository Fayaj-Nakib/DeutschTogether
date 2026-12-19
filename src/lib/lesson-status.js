/**
 * Confirmed production bug (comprehensive-overhaul brief, section 14): a
 * learner who scored 53% on a lesson still saw it marked "completed" on
 * the Progress page. Root cause: `lesson_progress.status` only ever means
 * "every required activity was attempted" (set by complete_lesson(), see
 * 00030_lesson_mastery_system.sql) -- it says nothing about whether the
 * learner actually passed. Several screens (LessonRow's checkmark icon,
 * the Progress page's status badge, the dashboard's "lessons completed"
 * count and its "Review lesson"/"Start lesson" button text) rendered
 * `status` directly, which reads as "done " regardless of `is_mastered`.
 *
 * This module is the single, pure, unit-tested place that turns
 * {status, is_mastered} into the four learner-facing states the
 * comprehensive-overhaul brief's state model asks for, so every screen
 * derives the same label from the same two columns instead of each
 * re-implementing (and risking re-breaking) the status/mastery
 * distinction on its own.
 */

export const LESSON_DISPLAY_STATUS = {
  NOT_STARTED: "not_started",
  IN_PROGRESS: "in_progress",
  NEEDS_PRACTICE: "needs_practice",
  MASTERED: "mastered",
};

export const LESSON_STATUS_LABEL = {
  [LESSON_DISPLAY_STATUS.NOT_STARTED]: "Not started",
  [LESSON_DISPLAY_STATUS.IN_PROGRESS]: "In progress",
  [LESSON_DISPLAY_STATUS.NEEDS_PRACTICE]: "Needs practice",
  [LESSON_DISPLAY_STATUS.MASTERED]: "Mastered",
};

/**
 * `progress` is a `lesson_progress` row (or null/undefined for "never
 * started"). `status: 'completed'` on its own only means every required
 * activity was attempted -- it is deliberately not treated as "done"
 * here unless `is_mastered` also agrees, which is exactly the
 * distinction the 53%-still-shows-completed bug was missing.
 */
export function getLessonDisplayStatus(progress) {
  if (!progress || !progress.status || progress.status === "not_started") {
    return LESSON_DISPLAY_STATUS.NOT_STARTED;
  }
  if (progress.status === "completed") {
    return progress.is_mastered ? LESSON_DISPLAY_STATUS.MASTERED : LESSON_DISPLAY_STATUS.NEEDS_PRACTICE;
  }
  return LESSON_DISPLAY_STATUS.IN_PROGRESS;
}

export function isLessonMastered(progress) {
  return getLessonDisplayStatus(progress) === LESSON_DISPLAY_STATUS.MASTERED;
}
