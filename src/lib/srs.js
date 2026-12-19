/**
 * Spaced-repetition scheduler: a documented SM-2 variant with four ratings
 * (Again / Hard / Good / Easy), the same rating set used by Anki and most
 * modern SRS apps. Pure function, independent of Supabase, so it is easy to
 * unit test (see tests/unit/srs.test.js) and to swap for a full FSRS
 * implementation later without touching call sites.
 *
 * Rationale for SM-2-variant over full FSRS for the MVP: SM-2 is simple,
 * well understood, needs no per-user statistical fitting, and is "good
 * enough" at the review volumes of a 2-100 person private beta. See
 * docs/CURRICULUM.md for the full write-up and the FSRS upgrade path.
 *
 * @typedef {'again'|'hard'|'good'|'easy'} Rating
 * @typedef {{ repetitions: number, easeFactor: number, intervalDays: number }} CardState
 */

const RATING_QUALITY = { again: 2, hard: 3, good: 4, easy: 5 };
const MIN_EASE_FACTOR = 1.3;

/**
 * @param {CardState} card
 * @param {Rating} rating
 * @returns {CardState & { dueInDays: number }}
 */
export function computeNextReview(card, rating) {
  const quality = RATING_QUALITY[rating];
  if (quality === undefined) {
    throw new Error(`Unknown rating: ${rating}`);
  }

  const prevEase = card.easeFactor ?? 2.5;
  const prevReps = card.repetitions ?? 0;
  const prevInterval = card.intervalDays ?? 0;

  let easeFactor = prevEase + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02));
  easeFactor = Math.max(MIN_EASE_FACTOR, Number(easeFactor.toFixed(2)));

  let repetitions;
  let intervalDays;

  if (quality < 3) {
    // "Again": reset the learning streak, review again soon (same day /
    // next short session) rather than after a full day.
    repetitions = 0;
    intervalDays = 0.25; // ~6 hours
  } else {
    repetitions = prevReps + 1;
    if (repetitions === 1) {
      intervalDays = 1;
    } else if (repetitions === 2) {
      intervalDays = 6;
    } else {
      intervalDays = Math.round(prevInterval * easeFactor * 10) / 10;
    }
    // "Hard" shortens the jump a full "good" review would have earned.
    if (rating === "hard") {
      intervalDays = Math.max(1, Math.round(intervalDays * 0.6 * 10) / 10);
    }
    // "Easy" gives a bonus beyond the standard jump.
    if (rating === "easy") {
      intervalDays = Math.round(intervalDays * 1.3 * 10) / 10;
    }
  }

  return {
    repetitions,
    easeFactor,
    intervalDays,
    dueInDays: intervalDays,
  };
}

/** True if a flashcard's due_at has passed. */
export function isDue(dueAtIso, now = new Date()) {
  return new Date(dueAtIso).getTime() <= now.getTime();
}
