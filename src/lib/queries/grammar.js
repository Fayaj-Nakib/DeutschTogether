// Grammar-pattern retention and targeted weak-concept remediation
// (redesign brief's governing continuation message, item 3). Mirrors the
// existing vocabulary/competency flashcard conventions in this file's
// sibling modules rather than inventing a parallel mechanism:
//   - scheduleGrammarPatternReview mirrors addVocabularyToFlashcards
//     (curriculum.js): the first time a learner encounters an exercise
//     tagged to a grammar pattern, that pattern enters the same SM-2
//     review queue vocabulary does, regardless of whether this one
//     attempt was correct -- per docs/EDUCATIONAL_ARCHITECTURE.md Section
//     4, "every new item enters spaced review from the moment it is
//     first taught, not only after a lesson 'ends'." Unlike competency
//     flashcards (scheduled only once 'demonstrated'/'verified', a
//     mastery-maintenance signal), a grammar pattern's own retention need
//     starts at first exposure, the same as vocabulary's.
//   - getWeakGrammarPatterns is the actual "targeted weak-concept
//     remediation": which specific structural patterns a learner keeps
//     getting wrong, aggregated across every unresolved mistake tagged to
//     that pattern (not just the per-mistake "practice again" link
//     Phase 5 already added, which is per-exercise/per-lesson, not
//     aggregated by the underlying concept).

// A pattern only counts as "weak enough to act on" (surfaced on the
// dashboard, prioritized in a practice session) once it's recurred -- a
// single slip is normal. The Progress page itself shows every pattern with
// at least one unresolved mistake (no threshold), since that page is an
// explicit, learner-requested lookup, not an unprompted interruption.
export const RECURRING_MISTAKE_THRESHOLD = 2;

export async function scheduleGrammarPatternReview(supabase, userId, exercise) {
  const patternIds = (exercise?.exercise_grammar_patterns ?? []).map((t) => t.grammar_pattern_id);
  if (patternIds.length === 0) return;

  const rows = patternIds.map((grammar_pattern_id) => ({ user_id: userId, grammar_pattern_id }));
  const { error } = await supabase
    .from("flashcards")
    .upsert(rows, { onConflict: "user_id,grammar_pattern_id", ignoreDuplicates: true });
  if (error) throw error;
}

// A mistake only counts toward a pattern if the mistake's own exercise is
// tagged to it -- exercise_grammar_patterns (00040) is the one source of
// truth for that link, same as exercise_competencies is for competencies.
// `mistake_logs.exercise_id` is nullable (ON DELETE SET NULL, per the
// Phase 5 "targeted mistake remediation" fix), so a mistake with no
// exercise, or whose exercise has no grammar-pattern tag, contributes
// nothing here -- the normal, expected case for most exercises, not an
// error.
export async function getWeakGrammarPatterns(supabase, userId) {
  const { data, error } = await supabase
    .from("mistake_logs")
    .select(
      "id, exercises(id, lesson_id, lessons(id, title), exercise_grammar_patterns(grammar_patterns(id, code, title, description, example_de, example_en)))"
    )
    .eq("user_id", userId)
    .eq("resolved", false);
  if (error) throw error;

  const byPattern = new Map();
  for (const mistake of data ?? []) {
    const tags = mistake.exercises?.exercise_grammar_patterns ?? [];
    const lesson = mistake.exercises?.lessons ?? null;
    for (const tag of tags) {
      const pattern = tag.grammar_patterns;
      if (!pattern) continue;
      const entry = byPattern.get(pattern.id) ?? { pattern, mistakeCount: 0, lesson };
      entry.mistakeCount += 1;
      byPattern.set(pattern.id, entry);
    }
  }

  return [...byPattern.values()].sort((a, b) => b.mistakeCount - a.mistakeCount);
}
