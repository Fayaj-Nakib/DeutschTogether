import { computeNextReview } from "@/lib/srs";

/**
 * priorityPatternIds (optional): grammar_pattern ids to surface first,
 * ahead of the normal due_at order -- used by the practice page to put a
 * learner's recurring grammar mistakes (planner improvements, "automatic
 * targeted remediation") at the front of a review session instead of
 * letting them sit behind whatever vocabulary happens to be due first.
 * Purely a re-sort of the same due set SM-2 already selected: it never
 * changes which cards are due, or their own due_at/interval, just the
 * order a short session encounters them in.
 */
export async function loadDueFlashcards(supabase, userId, limit = 20, priorityPatternIds = []) {
  const query = () => supabase
    .from("flashcards")
    .select(
      "*, vocabulary(*), competencies(id, code, mode, title, description), grammar_patterns(id, code, title, description, example_de, example_en)"
    )
    .eq("user_id", userId)
    .lte("due_at", new Date().toISOString())
    .order("due_at", { ascending: true });
  // Select priority cards before applying the session limit: sorting an
  // already-limited vocabulary queue could omit the weak pattern entirely.
  const priorityResult = priorityPatternIds.length
    ? await query().in("grammar_pattern_id", priorityPatternIds).limit(limit)
    : { data: [], error: null };
  if (priorityResult.error) throw priorityResult.error;
  const { data, error } = await query().limit(limit);
  if (error) throw error;
  const prioritized = priorityResult.data ?? [];
  const seen = new Set(prioritized.map((r) => r.id));
  return [...prioritized, ...(data ?? []).filter((r) => !seen.has(r.id))].slice(0, limit);
}

export async function reviewFlashcard(supabase, flashcard, rating) {
  const next = computeNextReview(
    {
      repetitions: flashcard.repetitions,
      easeFactor: flashcard.ease_factor,
      intervalDays: flashcard.interval_days,
    },
    rating
  );

  const dueAt = new Date(Date.now() + next.intervalDays * 24 * 60 * 60 * 1000).toISOString();

  const { error: updateError } = await supabase
    .from("flashcards")
    .update({
      repetitions: next.repetitions,
      ease_factor: next.easeFactor,
      interval_days: next.intervalDays,
      due_at: dueAt,
      last_rating: rating,
      last_reviewed_at: new Date().toISOString(),
    })
    .eq("id", flashcard.id);
  if (updateError) throw updateError;

  const { error: reviewError } = await supabase.from("flashcard_reviews").insert({
    flashcard_id: flashcard.id,
    user_id: flashcard.user_id,
    rating,
    interval_before: flashcard.interval_days,
    interval_after: next.intervalDays,
  });
  if (reviewError) throw reviewError;

  return { ...next, dueAt };
}

export async function listVocabulary(supabase, userId, { search, levelCode, mine } = {}) {
  // Curriculum words carry the lesson (and through it, the unit) they were
  // introduced in, so the library can be browsed in teaching order instead
  // of only as one alphabetical wall -- see VocabularyPage's grouping.
  let query = supabase
    .from("vocabulary")
    .select("*, cefr_levels(code), lessons(title, sort_order, modules(title, week_number))");
  if (mine) {
    query = query.eq("owner_id", userId).eq("is_custom", true);
  } else {
    query = query.eq("is_custom", false);
  }
  if (search) query = query.ilike("german_word", `%${search}%`);
  // The canonical library has 230 entries, beyond the former 200-row cap.
  // Fetch the first Data API page (1,000 rows); pagination is needed above that.
  const { data, error } = await query.order("german_word", { ascending: true }).range(0, 999);
  if (error) throw error;
  let rows = data ?? [];
  if (levelCode && !mine) rows = rows.filter((r) => r.cefr_levels?.code === levelCode);
  return rows;
}

export async function createCustomVocabulary(supabase, userId, languageId, values) {
  return supabase.from("vocabulary").insert({
    language_id: languageId,
    german_word: values.germanWord,
    article: values.article || null,
    plural_form: values.pluralForm || null,
    english_meaning: values.englishMeaning,
    example_sentence_de: values.exampleSentenceDe || null,
    example_sentence_en: values.exampleSentenceEn || null,
    is_custom: true,
    owner_id: userId,
  });
}

export async function deleteCustomVocabulary(supabase, id) {
  return supabase.from("vocabulary").delete().eq("id", id);
}
