export async function listAssessments(supabase, userId) {
  const { data: prefs, error: prefsError } = await supabase
    .from("learner_preferences")
    .select("current_level_code")
    .eq("user_id", userId)
    .maybeSingle();
  if (prefsError) throw prefsError;

  let query = supabase
    .from("assessments")
    .select("*, cefr_levels(code), assessment_questions(id, max_score)")
    .eq("status", "published")
    .order("week_number", { ascending: true });

  const { data: assessments, error: assessmentsError } = await query;
  if (assessmentsError) throw assessmentsError;

  const { data: attempts, error: attemptsError } = await supabase
    .from("assessment_attempts")
    .select("id, assessment_id, status, total_score, max_score, submitted_at")
    .eq("user_id", userId);
  if (attemptsError) throw attemptsError;

  const attemptByAssessment = new Map((attempts ?? []).map((a) => [a.assessment_id, a]));

  return (assessments ?? []).map((a) => ({
    ...a,
    relevant: !prefs || a.cefr_levels?.code === prefs.current_level_code,
    maxScore: (a.assessment_questions ?? []).reduce((s, q) => s + Number(q.max_score), 0),
    attempt: attemptByAssessment.get(a.id) ?? null,
  }));
}

export async function startOrResumeAttempt(supabase, assessmentId, userId) {
  const { data: existing, error: existingError } = await supabase
    .from("assessment_attempts")
    .select("*")
    .eq("assessment_id", assessmentId)
    .eq("user_id", userId)
    .eq("status", "in_progress")
    .maybeSingle();
  if (existingError) throw existingError;
  if (existing) return existing;

  const { data: created, error } = await supabase
    .from("assessment_attempts")
    .insert({ assessment_id: assessmentId, user_id: userId })
    .select()
    .single();

  if (error) {
    // Race: a second near-simultaneous call (e.g. React Strict Mode's
    // double-effect, a double click, or two open tabs) already created
    // the in_progress attempt between our check and insert -- re-fetch
    // the one that won instead of erroring. Same pattern as
    // ensureDailyAssignment in planner.js. Backed by a partial unique
    // index (00014_assessment_attempt_race.sql).
    if (error.code === "23505") {
      const { data: raceRow, error: refetchError } = await supabase
        .from("assessment_attempts")
        .select("*")
        .eq("assessment_id", assessmentId)
        .eq("user_id", userId)
        .eq("status", "in_progress")
        .single();
      if (refetchError) throw refetchError;
      return raceRow;
    }
    throw error;
  }
  return created;
}

export async function getAssessmentWithQuestions(supabase, assessmentId) {
  const { data, error } = await supabase
    .from("assessments")
    .select("*, cefr_levels(code, title), assessment_questions(*)")
    .eq("id", assessmentId)
    .single();
  if (error) throw error;
  return data;
}

export async function submitAnswer(supabase, attemptId, questionId, response, score, gradedBy) {
  return supabase.from("assessment_answers").upsert(
    { attempt_id: attemptId, question_id: questionId, response, score, graded_by: gradedBy },
    { onConflict: "attempt_id,question_id" }
  );
}

// Powers the per-question result breakdown on the graded view, mirroring
// the same correct/incorrect-with-reference pattern ExerciseFeedback already
// uses for reading/listening comprehension, so a learner's assessment result
// looks and reads like the rest of the app's result screens.
export async function getAssessmentAnswers(supabase, attemptId) {
  const { data, error } = await supabase
    .from("assessment_answers")
    .select("question_id, response, score, graded_by")
    .eq("attempt_id", attemptId);
  if (error) throw error;
  return data ?? [];
}

export async function finalizeAttempt(supabase, attemptId) {
  const { data: answers, error: answersError } = await supabase.from("assessment_answers").select("score").eq("attempt_id", attemptId);
  if (answersError) throw answersError;
  const totalScore = (answers ?? []).reduce((s, a) => s + (Number(a.score) || 0), 0);

  const { data: attempt, error: attemptError } = await supabase.from("assessment_attempts").select("assessment_id").eq("id", attemptId).single();
  if (attemptError) throw attemptError;
  const { data: questions, error: questionsError } = await supabase.from("assessment_questions").select("max_score").eq("assessment_id", attempt.assessment_id);
  if (questionsError) throw questionsError;
  const maxScore = (questions ?? []).reduce((s, q) => s + Number(q.max_score), 0);

  return supabase
    .from("assessment_attempts")
    .update({ status: "graded", submitted_at: new Date().toISOString(), total_score: totalScore, max_score: maxScore })
    .eq("id", attemptId);
}
