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
  const { data, error } = await supabase
    .from("flashcards")
    .select(
      "*, vocabulary(*), competencies(id, code, mode, title, description), grammar_patterns(id, code, title, description, example_de, example_en)"
    )
    .eq("user_id", userId)
    .lte("due_at", new Date().toISOString())
    .order("due_at", { ascending: true })
    .limit(limit);
  if (error) throw error;
  const rows = data ?? [];
  if (priorityPatternIds.length === 0) return rows;

  const priority = new Set(priorityPatternIds);
  const prioritized = rows.filter((r) => r.grammar_pattern_id && priority.has(r.grammar_pattern_id));
  const rest = rows.filter((r) => !(r.grammar_pattern_id && priority.has(r.grammar_pattern_id)));
  return [...prioritized, ...rest];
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

  await supabase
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

  await supabase.from("flashcard_reviews").insert({
    flashcard_id: flashcard.id,
    user_id: flashcard.user_id,
    rating,
    interval_before: flashcard.interval_days,
    interval_after: next.intervalDays,
  });

  return { ...next, dueAt };
}

export async function listVocabulary(supabase, userId, { search, levelCode, mine } = {}) {
  let query = supabase.from("vocabulary").select("*, cefr_levels(code)");
  if (mine) {
    query = query.eq("owner_id", userId).eq("is_custom", true);
  } else {
    query = query.eq("is_custom", false);
  }
  if (search) query = query.ilike("german_word", `%${search}%`);
  const { data, error } = await query.order("german_word", { ascending: true }).limit(200);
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
