import { pickAttempts } from "@/lib/assessment-summary";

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

  // A learner may have several attempts per assessment (retakes keep every
  // earlier graded attempt). Show the in-progress one if any, otherwise the
  // most recent graded result -- never an arbitrary row.
  const attemptsByAssessment = new Map();
  for (const a of attempts ?? []) {
    if (!attemptsByAssessment.has(a.assessment_id)) attemptsByAssessment.set(a.assessment_id, []);
    attemptsByAssessment.get(a.assessment_id).push(a);
  }

  return (assessments ?? []).map((a) => {
    const { inProgress, latestGraded, gradedCount } = pickAttempts(attemptsByAssessment.get(a.id));
    return {
      ...a,
      relevant: !prefs || a.cefr_levels?.code === prefs.current_level_code,
      maxScore: (a.assessment_questions ?? []).reduce((s, q) => s + Number(q.max_score), 0),
      attempt: inProgress ?? latestGraded ?? null,
      latestGraded,
      gradedCount,
    };
  });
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
  // Previously returned the raw { error } result, which callers never
  // checked: a failed save silently produced a lower total. Throw instead.
  const { error } = await supabase.from("assessment_answers").upsert(
    { attempt_id: attemptId, question_id: questionId, response, score, graded_by: gradedBy },
    { onConflict: "attempt_id,question_id" }
  );
  if (error) throw error;
}

/** Most recent graded attempt for this learner and assessment (retakes keep older ones). */
export async function getLatestGradedAttempt(supabase, assessmentId, userId) {
  const { data, error } = await supabase
    .from("assessment_attempts")
    .select("*")
    .eq("assessment_id", assessmentId)
    .eq("user_id", userId)
    .eq("status", "graded")
    .order("submitted_at", { ascending: false })
    .limit(1);
  if (error) throw error;
  return data?.[0] ?? null;
}

export async function countGradedAttempts(supabase, assessmentId, userId) {
  const { count, error } = await supabase
    .from("assessment_attempts")
    .select("id", { count: "exact", head: true })
    .eq("assessment_id", assessmentId)
    .eq("user_id", userId)
    .eq("status", "graded");
  if (error) throw error;
  return count ?? 0;
}

/** Published lessons for the given unit numbers, for "review this" links. */
export async function getLessonsForUnits(supabase, cefrLevelId, units) {
  if (!units?.length) return [];
  const { data, error } = await supabase
    .from("modules")
    .select("week_number, title, courses!inner(cefr_level_id), lessons(id, title, sort_order, status)")
    .eq("courses.cefr_level_id", cefrLevelId)
    .in("week_number", units)
    .order("week_number", { ascending: true });
  if (error) throw error;
  return (data ?? []).map((m) => ({
    unit: m.week_number,
    title: m.title,
    lessons: (m.lessons ?? []).filter((l) => l.status === "published").sort((a, b) => a.sort_order - b.sort_order),
  }));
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

/**
 * Submit an attempt. With migration 00051 the database computes every score and
 * total from the stored answer keys, ignores the values sent here, and treats a
 * repeated submit as a no-op. The totals are still sent so a frontend deployed
 * before 00051 keeps showing results (the pre-00051 behaviour).
 */
export async function finalizeAttempt(supabase, attemptId) {
  const { data: answers, error: answersError } = await supabase.from("assessment_answers").select("score").eq("attempt_id", attemptId);
  if (answersError) throw answersError;
  const totalScore = (answers ?? []).reduce((s, a) => s + (Number(a.score) || 0), 0);

  const { data: attempt, error: attemptError } = await supabase.from("assessment_attempts").select("assessment_id").eq("id", attemptId).single();
  if (attemptError) throw attemptError;
  const { data: questions, error: questionsError } = await supabase.from("assessment_questions").select("max_score").eq("assessment_id", attempt.assessment_id);
  if (questionsError) throw questionsError;
  const maxScore = (questions ?? []).reduce((s, q) => s + Number(q.max_score), 0);

  const { error } = await supabase
    .from("assessment_attempts")
    .update({ status: "graded", submitted_at: new Date().toISOString(), total_score: totalScore, max_score: maxScore })
    .eq("id", attemptId);
  if (error) throw error;
}
