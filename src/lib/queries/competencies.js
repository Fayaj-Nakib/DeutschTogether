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
