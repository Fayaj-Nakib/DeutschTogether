/**
 * Pure summary of one assessment attempt for the results screen.
 *
 * The stored attempt total (assessment_attempts.total_score) adds
 * automatically graded points and learners' own self-scores together; showing
 * that as one percentage would present a self-rating as if it were measured.
 * This keeps them apart:
 *   auto   - objectively graded points, with a percentage over auto questions
 *            only (unanswered auto questions count as 0 and are listed)
 *   self   - self-assessed points, reported separately, never as a percentage
 * Questions added to an assessment after this attempt was submitted
 * (content.added_on later than submitted_at) are reported as "added later",
 * not as unanswered, so a historical result is not retroactively lowered.
 */
export function summarizeAttempt(questions, answers, attempt) {
  const byQuestion = new Map((answers ?? []).map((a) => [a.question_id, a]));
  const submitted = attempt?.submitted_at ? new Date(attempt.submitted_at) : null;
  const auto = { earned: 0, possible: 0, correct: 0, total: 0, unanswered: 0 };
  const self = { earned: 0, possible: 0, answered: 0, total: 0 };
  const items = [];

  for (const q of [...(questions ?? [])].sort((a, b) => a.sort_order - b.sort_order)) {
    const answer = byQuestion.get(q.id) ?? null;
    const addedOn = q.content?.added_on ? new Date(q.content.added_on) : null;
    const addedLater = !answer && submitted && addedOn && addedOn > submitted;
    const max = Number(q.max_score) || 0;
    const isAuto = q.grading_mode === "auto";
    let status;
    if (addedLater) status = "added_later";
    else if (!answer) status = "unanswered";
    else if (isAuto) status = Number(answer.score) >= max ? "correct" : "incorrect";
    else status = "self_assessed";

    if (!addedLater) {
      if (isAuto) {
        auto.total += 1;
        auto.possible += max;
        if (answer) auto.earned += Number(answer.score) || 0;
        if (status === "correct") auto.correct += 1;
        if (status === "unanswered") auto.unanswered += 1;
      } else {
        self.total += 1;
        self.possible += max;
        if (answer) {
          self.answered += 1;
          self.earned += Number(answer.score) || 0;
        }
      }
    }
    items.push({ question: q, answer, status, reviewUnit: q.content?.review_unit ?? null });
  }

  const percent = auto.possible > 0 ? Math.round((auto.earned / auto.possible) * 100) : null;
  const reviewUnits = [...new Set(items.filter((i) => i.status === "incorrect" || i.status === "unanswered").map((i) => i.reviewUnit).filter((u) => u != null))].sort((a, b) => a - b);
  return { auto: { ...auto, percent }, self, items, reviewUnits };
}

/** Choose what the list/detail view should show for one assessment from all of a learner's attempts. */
export function pickAttempts(attempts) {
  const inProgress = (attempts ?? []).find((a) => a.status === "in_progress") ?? null;
  const graded = (attempts ?? [])
    .filter((a) => a.status === "graded")
    .sort((a, b) => new Date(b.submitted_at ?? 0) - new Date(a.submitted_at ?? 0));
  return { inProgress, latestGraded: graded[0] ?? null, gradedCount: graded.length };
}

/** Normalise a typed answer the same way for every auto-graded text question. */
export function normalizeAnswer(text) {
  return String(text ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

/** Clamp a self-score into [0, max]; returns null for an empty/invalid value. */
export function clampSelfScore(value, max) {
  if (value === "" || value === null || value === undefined) return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.min(Math.max(0, Math.round(n)), Number(max) || 0);
}
