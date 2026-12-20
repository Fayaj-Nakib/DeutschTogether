import { getAlreadyCoveredLessonIds } from "@/lib/planner";

export async function listEnrolledCourseTree(supabase, userId) {
  const { data: enrollment, error: enrollmentError } = await supabase
    .from("enrollments")
    .select("course_id, courses(id, title, cefr_levels(code, title))")
    .eq("user_id", userId)
    .eq("status", "active")
    .limit(1)
    .maybeSingle();
  if (enrollmentError) throw enrollmentError;

  if (!enrollment) return null;

  const courseId = enrollment.course_id;

  const [{ data: modules, error: modulesError }, { data: progressRows, error: progressError }, alreadyCoveredIds] =
    await Promise.all([
      supabase
        .from("modules")
        .select("id, title, description, week_number, status, lessons(id, title, status, sort_order, estimated_minutes, skill_focus)")
        .eq("course_id", courseId)
        .order("week_number", { ascending: true }),
      supabase.from("lesson_progress").select("lesson_id, status, score, is_mastered").eq("user_id", userId),
      // Phase 4/8: a lesson the learner never opened can still be fully
      // covered by competency evidence recorded elsewhere -- without this,
      // the curriculum browser showed it as plain "not started", the same
      // lesson_progress-primacy conflict already fixed for the planner's
      // own sequencing. See getAlreadyCoveredLessonIds' doc comment.
      getAlreadyCoveredLessonIds(supabase, userId),
    ]);
  if (modulesError) throw modulesError;
  if (progressError) throw progressError;

  const progressByLesson = new Map((progressRows ?? []).map((p) => [p.lesson_id, p]));

  const modulesWithProgress = (modules ?? []).map((m) => ({
    ...m,
    lessons: (m.lessons ?? [])
      .slice()
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((l) => ({
        ...l,
        progress: progressByLesson.get(l.id) ?? null,
        alreadyCoveredElsewhere: alreadyCoveredIds.has(l.id),
      })),
  }));

  return { course: enrollment.courses, modules: modulesWithProgress };
}

export async function listPublishedCourses(supabase) {
  const { data, error } = await supabase
    .from("courses")
    .select("id, title, description, cefr_levels(code, title)")
    .eq("status", "published")
    .order("sort_order", { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export async function enrollInCourse(supabase, userId, courseId) {
  const { error } = await supabase
    .from("enrollments")
    .upsert({ user_id: userId, course_id: courseId }, { onConflict: "user_id,course_id" });
  if (error) throw error;
}

export async function getLessonDetail(supabase, lessonId, userId) {
  const [lessonRes, exercisesRes, contentRes, resourcesRes, progressRes] = await Promise.all([
    supabase.from("lessons").select("*, modules(title, week_number, course_id)").eq("id", lessonId).single(),
    // `content` and `correct_answer` are deliberately NOT selected here
    // (see contentRes below) -- 00039_information_gap_data_boundary.sql:
    // a plain row-level select on `exercises` sends a row's full jsonb
    // `content` to any authenticated caller verbatim, which for an
    // information-gap exercise means BOTH partners' secret cards travel
    // over the wire to whoever asks, regardless of which role (if any)
    // they've chosen -- the old DOM-only gating in InformationGapTask was
    // real UX but never an actual confidentiality boundary. Every other
    // column here is not role-sensitive, so this main query is otherwise
    // unchanged, including the pause/resume `exercise_attempts` embed
    // (Phase 3: reopening a lesson used to always restart every exercise
    // from the first one, even ones already answered and recorded). RLS
    // already scopes exercise_attempts to its own owner; the user_id is
    // still selected and filtered client-side below as a safety net for
    // callers that bypass RLS (e.g. service-role tests), not as the real
    // enforcement.
    supabase
      .from("exercises")
      .select(
        "id, lesson_id, skill, type, stage, prompt, prompt_en, explanation, points, sort_order, status, exercise_competencies(competency_id, is_primary), exercise_grammar_patterns(grammar_pattern_id, is_primary), exercise_attempts(response, attempted_at, user_id)"
      )
      .eq("lesson_id", lessonId)
      .eq("status", "published")
      .order("sort_order"),
    // The only path to `content`/`correct_answer` now: a SECURITY
    // DEFINER function that filters an information-gap exercise's
    // content by the caller's own already-chosen role (server-side,
    // before it ever leaves Postgres) and returns every other exercise's
    // content completely unfiltered, exactly as the plain select used to.
    supabase.rpc("get_lesson_exercise_content", { p_lesson_id: lessonId }),
    supabase.from("curriculum_resources").select("*").eq("lesson_id", lessonId),
    supabase
      .from("lesson_progress")
      .select("status, score, is_mastered, required_total, required_completed")
      .eq("lesson_id", lessonId)
      .eq("user_id", userId)
      .maybeSingle(),
  ]);
  if (lessonRes.error && lessonRes.error.code !== "PGRST116") throw lessonRes.error;
  if (exercisesRes.error) throw exercisesRes.error;
  if (contentRes.error) throw contentRes.error;
  if (resourcesRes.error) throw resourcesRes.error;
  if (progressRes.error) throw progressRes.error;

  const contentById = new Map((contentRes.data ?? []).map((row) => [row.exercise_id, row]));

  const exercises = (exercisesRes.data ?? []).map((ex) => {
    const ownAttempts = (ex.exercise_attempts ?? []).filter((a) => a.user_id === userId);
    const latest = ownAttempts.sort((a, b) => new Date(b.attempted_at) - new Date(a.attempted_at))[0] ?? null;
    const { exercise_attempts, ...rest } = ex;
    const contentRow = contentById.get(ex.id);
    return {
      ...rest,
      content: contentRow?.content ?? {},
      correct_answer: contentRow?.correct_answer ?? null,
      previousResponse: latest?.response ?? null,
    };
  });

  return {
    lesson: lessonRes.data ?? null,
    exercises,
    resources: resourcesRes.data ?? [],
    progress: progressRes.data ?? null,
  };
}

/** Records (or confirms, if already chosen -- sticky by design, see
 * 00039_information_gap_data_boundary.sql) this user's role for a
 * two-role information-gap exercise, and returns that exercise's content
 * filtered accordingly. The ONLY way a role is ever written; there is no
 * direct-table-insert alternative the UI uses. */
export async function chooseInformationGapRole(supabase, exerciseId, role) {
  const { data, error } = await supabase.rpc("choose_information_gap_role", {
    p_exercise_id: exerciseId,
    p_role: role,
  });
  if (error) throw error;
  return data;
}

export async function recordAttempt(supabase, { userId, exerciseId, dailyAssignmentId, response, isCorrect, score, gradedBy }) {
  const { data, error } = await supabase
    .from("exercise_attempts")
    .insert({
      user_id: userId,
      exercise_id: exerciseId,
      daily_assignment_id: dailyAssignmentId ?? null,
      response,
      is_correct: isCorrect,
      score,
      graded_by: gradedBy ?? "auto",
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

/**
 * Competency framework (docs/EDUCATIONAL_ARCHITECTURE.md /
 * 00035_competency_framework.sql): derives typed evidence from one just-
 * recorded exercise attempt, for whichever competencies that exercise is
 * tagged into (`exercise.exercise_competencies`, embedded by
 * getLessonDetail's query above -- nothing here queries for tags itself).
 * Never throws into the caller's completion flow: a tagging gap or a
 * transient RPC failure here must not block recording the attempt or
 * completing the lesson, which already succeeded by the time this runs.
 *
 * Returns the resulting competency_progress row(s) (possibly empty), so a
 * caller can act on a status that just changed -- e.g. scheduling a
 * competency for spaced review the moment it first reaches 'demonstrated'
 * (see scheduleCompetencyReview in queries/competencies.js).
 */
export async function syncCompetencyEvidenceForAttempt(supabase, { exercise, attempt, result }) {
  const tags = exercise?.exercise_competencies ?? [];
  if (tags.length === 0) return [];

  try {
    if (result.gradable) {
      const { data, error } = await supabase.rpc("sync_objective_evidence", { p_exercise_attempt_id: attempt.id });
      if (error) throw error;
      return data ?? [];
    }
    // Subjective (writing_prompt/speaking_prompt) exercises: only log
    // self-assessed evidence when a rubric was actually checked off
    // (result.score is not null) -- "succeeded" means every rubric
    // criterion was met, per docs/SECURITY.md's self-assessment ceiling:
    // this is still only ever self_assessed evidence, which can move a
    // competency to 'practiced' at most, never past it on its own.
    if (result.score === null || result.score === undefined) return [];
    const succeeded = result.maxScore ? result.score >= result.maxScore : result.score > 0;
    const results = await Promise.all(
      tags.map((tag) =>
        supabase.rpc("record_self_assessment", {
          p_competency_id: tag.competency_id,
          p_succeeded: succeeded,
          p_exercise_attempt_id: attempt.id,
        })
      )
    );
    return results.map((r) => r.data).filter(Boolean);
  } catch {
    // Best-effort: competency evidence is a secondary, additive signal:
    // see this function's own doc comment above.
    return [];
  }
}

export async function logMistake(supabase, { userId, exerciseId, skillArea, description }) {
  const { error } = await supabase.from("mistake_logs").insert({
    user_id: userId,
    exercise_id: exerciseId,
    skill_area: skillArea,
    description,
  });
  if (error) throw error;
}

/** Marks a lesson 'in_progress' on open. Can never set 'completed' --
 * that transition is only ever computed and recorded by completeLesson()
 * below; a database trigger (00030_lesson_mastery_system.sql) enforces
 * this server-side regardless of what a client sends. Callers should also
 * skip calling this at all when the lesson is already completed (see
 * LessonDetail in learn/page.js), so reopening a finished lesson never
 * even attempts to touch its status. */
export async function markLessonInProgress(supabase, { userId, lessonId }) {
  const { error } = await supabase.from("lesson_progress").upsert(
    { user_id: userId, lesson_id: lessonId, status: "in_progress", started_at: new Date().toISOString() },
    { onConflict: "user_id,lesson_id", ignoreDuplicates: false }
  );
  if (error) throw error;
}

/** Authoritative lesson completion: a Postgres function recomputes
 * required-activity completion and the objective mastery score from the
 * caller's own exercise_attempts rows and records the result -- the
 * client never gets to assert a status or score directly. Returns the
 * resulting lesson_progress row. */
export async function completeLesson(supabase, lessonId) {
  const { data, error } = await supabase.rpc("complete_lesson", { p_lesson_id: lessonId });
  if (error) throw error;
  return data;
}

const OBJECTIVE_TYPES = new Set([
  "multiple_choice",
  "fill_blank",
  "sentence_order",
  "reading_comprehension",
  "listening_comprehension",
]);

/** Everything the lesson-results view needs: a per-skill breakdown of the
 * objective score, this lesson's unresolved mistakes, and whether the
 * writing/speaking (subjective, excluded from mastery %) activities were
 * at least attempted. */
export async function getLessonResults(supabase, userId, lessonId) {
  const { data: exercises, error: exercisesError } = await supabase
    .from("exercises")
    .select("id, type, skill, points")
    .eq("lesson_id", lessonId)
    .eq("status", "published");
  if (exercisesError) throw exercisesError;

  const exerciseIds = (exercises ?? []).map((e) => e.id);
  const [attemptsRes, mistakesRes] = await Promise.all([
    exerciseIds.length
      ? supabase
          .from("exercise_attempts")
          .select("exercise_id, score, attempted_at")
          .eq("user_id", userId)
          .in("exercise_id", exerciseIds)
          .order("attempted_at", { ascending: true })
      : Promise.resolve({ data: [], error: null }),
    exerciseIds.length
      ? supabase
          .from("mistake_logs")
          .select("id, skill_area, description, resolved")
          .eq("user_id", userId)
          .in("exercise_id", exerciseIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (attemptsRes.error) throw attemptsRes.error;
  if (mistakesRes.error) throw mistakesRes.error;

  // Rows came back ordered oldest-first, so the last write for a given
  // exercise in this Map is that exercise's most recent attempt.
  const latestByExercise = new Map();
  for (const a of attemptsRes.data ?? []) latestByExercise.set(a.exercise_id, a);

  const skillBuckets = new Map();
  let writingTotal = 0, writingDone = 0, speakingTotal = 0, speakingDone = 0;

  for (const ex of exercises ?? []) {
    const attempt = latestByExercise.get(ex.id);
    if (ex.type === "writing_prompt") {
      writingTotal += 1;
      if (attempt) writingDone += 1;
      continue;
    }
    if (ex.type === "speaking_prompt") {
      speakingTotal += 1;
      if (attempt) speakingDone += 1;
      continue;
    }
    if (!OBJECTIVE_TYPES.has(ex.type)) continue;
    const bucket = skillBuckets.get(ex.skill) ?? { skill: ex.skill, earned: 0, total: 0 };
    bucket.total += ex.points;
    if (attempt) bucket.earned += Math.min(Number(attempt.score) || 0, ex.points);
    skillBuckets.set(ex.skill, bucket);
  }

  return {
    skillBreakdown: Array.from(skillBuckets.values()),
    mistakes: (mistakesRes.data ?? []).filter((m) => !m.resolved),
    writing: writingTotal > 0 ? { total: writingTotal, done: writingDone } : null,
    speaking: speakingTotal > 0 ? { total: speakingTotal, done: speakingDone } : null,
  };
}

/** The next published lesson after this one: later in the same module/week
 * if there is one, otherwise the first published lesson of the next
 * published week. Returns null for the last lesson in the course. */
export async function getNextLessonId(supabase, lessonId) {
  const { data: current, error } = await supabase
    .from("lessons")
    .select("sort_order, module_id, modules(course_id, week_number)")
    .eq("id", lessonId)
    .single();
  if (error) throw error;

  const { data: laterInModule, error: laterError } = await supabase
    .from("lessons")
    .select("id")
    .eq("module_id", current.module_id)
    .eq("status", "published")
    .gt("sort_order", current.sort_order)
    .order("sort_order", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (laterError) throw laterError;
  if (laterInModule) return laterInModule.id;

  const { data: nextModule, error: nextModuleError } = await supabase
    .from("modules")
    .select("id")
    .eq("course_id", current.modules.course_id)
    .eq("week_number", current.modules.week_number + 1)
    .eq("status", "published")
    .maybeSingle();
  if (nextModuleError) throw nextModuleError;
  if (!nextModule) return null;

  const { data: firstLesson, error: firstLessonError } = await supabase
    .from("lessons")
    .select("id")
    .eq("module_id", nextModule.id)
    .eq("status", "published")
    .order("sort_order", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (firstLessonError) throw firstLessonError;
  return firstLesson?.id ?? null;
}

export async function addVocabularyToFlashcards(supabase, userId, vocabularyIds) {
  if (!vocabularyIds?.length) return;
  const rows = vocabularyIds.map((vocabulary_id) => ({ user_id: userId, vocabulary_id }));
  const { error } = await supabase.from("flashcards").upsert(rows, { onConflict: "user_id,vocabulary_id", ignoreDuplicates: true });
  if (error) throw error;
}
