// Phase F (docs/EDUCATIONAL_ARCHITECTURE.md's roadmap): the first UI
// surface for the competency framework added in
// 00035_competency_framework.sql. A competency with no evidence yet has
// no competency_progress row at all (00035's recompute function only ever
// inserts one once evidence exists) -- this merges the full competency
// list with whatever progress rows exist, defaulting every untouched one
// to 'not_started', so a learner sees the complete 27-item map, not just
// the competencies they've already touched.

export const COMPETENCY_MODE_LABEL = {
  listening: "Listening",
  reading: "Reading",
  spoken_interaction: "Spoken interaction",
  spoken_production: "Spoken production",
  writing: "Writing",
};

export async function getCompetencyOverview(supabase, userId) {
  const [competenciesRes, progressRes] = await Promise.all([
    supabase.from("competencies").select("id, code, mode, title").order("sort_order"),
    supabase.from("competency_progress").select("competency_id, status").eq("user_id", userId),
  ]);
  if (competenciesRes.error) throw competenciesRes.error;
  if (progressRes.error) throw progressRes.error;

  const statusByCompetency = new Map(progressRes.data.map((p) => [p.competency_id, p.status]));

  return competenciesRes.data.map((c) => ({
    ...c,
    status: statusByCompetency.get(c.id) ?? "not_started",
  }));
}

// Phase 6 of the redesign brief: a real partner-assessment submission
// surface for record_partner_assessment() (00035), not just the RPC in
// isolation. Scoped to spoken_interaction/spoken_production competencies --
// what a partner can actually observe directly in a shared practice
// session, as opposed to reading/writing/listening, which the app already
// grades or self-assesses elsewhere. `description` is returned so the UI
// can show the competency's own CEFR can-do wording as the rubric a
// partner is judging against -- a transparent, pre-existing criterion,
// not an invented one.
export async function getSpeakingCompetencies(supabase) {
  const { data, error } = await supabase
    .from("competencies")
    .select("id, code, mode, title, description")
    .in("mode", ["spoken_interaction", "spoken_production"])
    .order("sort_order");
  if (error) throw error;
  return data;
}

export async function recordPartnerAssessment(supabase, { subjectUserId, competencyId, practiceSessionId, succeeded, notes }) {
  const { data, error } = await supabase.rpc("record_partner_assessment", {
    p_subject_user_id: subjectUserId,
    p_competency_id: competencyId,
    p_practice_session_id: practiceSessionId,
    p_succeeded: succeeded,
    p_notes: notes || null,
  });
  if (error) throw error;
  return data;
}

// Phase 5 of the redesign brief: "nothing yet generates or surfaces a
// competency/grammar flashcard in the practice UI" -- this closes that gap
// by scheduling a competency for the same SM-2 review queue vocabulary
// already uses, the moment it first reaches 'demonstrated' or 'verified'
// (00035's genuinely-independent-evidence bar, not a single pass). Mirrors
// addVocabularyToFlashcards' upsert exactly (curriculum.js): `vocabulary_id`
// stays null, which is what the flashcards_subject_check CHECK (00036)
// requires for a competency-backed card, and the (user_id, competency_id)
// unique constraint it also added makes this upsert idempotent -- calling
// it again for an already-scheduled competency changes nothing.
// Phase 6 of the redesign brief: the one honestly-documented gap left after
// the partner-assessment UI (docs/SECURITY.md's "Partner-assessment UI"
// section) -- notes a partner left about a learner were stored and already
// readable under that learner's own existing RLS policy ("owner or admin
// can select"), but no screen ever showed them. This is a pure read: no new
// RLS, no new authorization, just a query the subject's own policy already
// permits. `assessed_by:profiles!assessed_by(display_name)` resolves who
// left the note without exposing anything beyond their display name.
export async function getPartnerFeedback(supabase, userId) {
  const { data, error } = await supabase
    .from("competency_evidence")
    .select("id, succeeded, notes, recorded_at, competencies(code, title), assessed_by:profiles!assessed_by(display_name)")
    .eq("user_id", userId)
    .eq("evidence_type", "partner_assessed")
    .order("recorded_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function scheduleCompetencyReview(supabase, userId, progressRows) {
  const competencyIds = (progressRows ?? [])
    .filter((row) => row && (row.status === "demonstrated" || row.status === "verified"))
    .map((row) => row.competency_id);
  if (competencyIds.length === 0) return;

  const rows = competencyIds.map((competency_id) => ({ user_id: userId, competency_id }));
  const { error } = await supabase
    .from("flashcards")
    .upsert(rows, { onConflict: "user_id,competency_id", ignoreDuplicates: true });
  if (error) throw error;
}
