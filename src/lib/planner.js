/**
 * Daily planner: picks (or creates) today's assignment for a learner. Runs
 * entirely on the client against Supabase (RLS-scoped to the caller), so
 * there is no server cron -- the assignment for "today" is generated
 * lazily the first time the learner opens the dashboard or Learn tab on a
 * given day in their own timezone.
 *
 * Missed days are never penalised: there is no streak counter anywhere in
 * this module. A learner who skips three days simply gets the next
 * incomplete lesson when they come back.
 *
 * Lesson selection (findNextLesson) considers two independent signals, not
 * just one: `lesson_progress.is_mastered` (has *this* lesson's own
 * exercises actually been passed) and the learner's `competency_progress`
 * (has the material it teaches already been genuinely demonstrated some
 * other way). See lessonsAlreadyCoveredElsewhere()'s own doc comment below
 * for why the latter exists and what it deliberately does not yet do.
 */

/** Today's date (YYYY-MM-DD) in the learner's IANA timezone. */
export function todayInTimezone(timezone) {
  return new Date().toLocaleDateString("en-CA", { timeZone: timezone || "UTC" });
}

/**
 * Ensures a daily_assignments row exists for "today" for this user, and
 * returns it (with the resolved lesson + exercises attached).
 */
export async function ensureDailyAssignment(supabase, { userId, timezone }) {
  const date = todayInTimezone(timezone);

  const { data: existing } = await supabase
    .from("daily_assignments")
    .select("*")
    .eq("user_id", userId)
    .eq("assignment_date", date)
    .maybeSingle();

  if (existing) {
    return hydrateAssignment(supabase, existing);
  }

  const lesson = await findNextLesson(supabase, userId);
  const dueCount = await countDueFlashcards(supabase, userId);

  const exerciseIds = lesson ? await listExerciseIds(supabase, lesson.id) : [];

  const { data: created, error } = await supabase
    .from("daily_assignments")
    .insert({
      user_id: userId,
      assignment_date: date,
      lesson_id: lesson?.id ?? null,
      exercise_ids: exerciseIds,
      flashcards_due_count: dueCount,
    })
    .select("*")
    .single();

  if (error) {
    // Race: another tab created it between our check and insert. Re-fetch.
    if (error.code === "23505") {
      const { data: raceRow } = await supabase
        .from("daily_assignments")
        .select("*")
        .eq("user_id", userId)
        .eq("assignment_date", date)
        .single();
      return hydrateAssignment(supabase, raceRow);
    }
    throw error;
  }

  return hydrateAssignment(supabase, created);
}

async function hydrateAssignment(supabase, assignment) {
  if (!assignment) return null;
  let lesson = null;
  if (assignment.lesson_id) {
    const { data } = await supabase
      .from("lessons")
      .select("*, modules(title, week_number, course_id)")
      .eq("id", assignment.lesson_id)
      .maybeSingle();
    lesson = data ?? null;
  }
  return { ...assignment, lesson };
}

/**
 * Shared by findNextLesson() and getAlreadyCoveredLessonIds(): the
 * learner's full ordered lesson sequence across their active enrollments,
 * plus which of those lessons are already mastered via lesson_progress.
 * Pulled out so the dashboard (Phase 4/8) can ask "which lessons does the
 * learner's competency evidence already cover?" using the exact same
 * lesson universe and mastery definition the planner itself uses, instead
 * of a second, potentially-divergent re-derivation.
 */
async function getOrderedLessonsAndMastery(supabase, userId) {
  const { data: enrollments } = await supabase
    .from("enrollments")
    .select("course_id")
    .eq("user_id", userId)
    .eq("status", "active");

  const courseIds = (enrollments ?? []).map((e) => e.course_id);
  if (courseIds.length === 0) return { ordered: [], masteredIds: new Set() };

  const { data: preferences, error: preferencesError } = await supabase
    .from("learner_preferences").select("foundations_skipped").eq("user_id", userId).maybeSingle();
  if (preferencesError) throw preferencesError;

  const { data: modules } = await supabase
    .from("modules")
    .select("id, week_number, course_id")
    .in("course_id", courseIds)
    .eq("status", "published")
    .order("week_number", { ascending: true });

  if (!modules?.length) return { ordered: [], masteredIds: new Set() };

  const { data: lessons } = await supabase
    .from("lessons")
    .select("id, sort_order, module_id")
    .in(
      "module_id",
      modules.map((m) => m.id)
    )
    .eq("status", "published")
    .eq("is_optional", false)
    .order("sort_order", { ascending: true });

  if (!lessons?.length) return { ordered: [], masteredIds: new Set() };

  // Required sequential progression stays locked until mastery, not mere
  // attempt-completion: status='completed' only means every required
  // activity was attempted (see docs/CURRICULUM.md's mastery system) --
  // gating on it alone let the planner hand out the *next* lesson to a
  // learner who scored, say, 53% on this one, skipping the remediation
  // the comprehensive-overhaul brief requires. is_mastered is the one
  // column that actually means "passed."
  const { data: masteredRows } = await supabase
    .from("lesson_progress")
    .select("lesson_id")
    .eq("user_id", userId)
    .eq("is_mastered", true);

  const masteredIds = new Set((masteredRows ?? []).map((r) => r.lesson_id));

  const moduleOrder = new Map(modules.map((m, idx) => [m.id, idx]));
  const foundationModules = new Set(modules.filter((m) => m.week_number === 0).map((m) => m.id));
  const ordered = lessons.filter((l) => !preferences?.foundations_skipped || !foundationModules.has(l.module_id)).sort((a, b) => {
    const mA = moduleOrder.get(a.module_id) ?? 0;
    const mB = moduleOrder.get(b.module_id) ?? 0;
    if (mA !== mB) return mA - mB;
    return a.sort_order - b.sort_order;
  });

  return { ordered, masteredIds };
}

/** Exported for the Learn page's curriculum browser (CurriculumBrowser in
 * src/app/(app)/learn/page.js), so it can highlight exactly the lesson the
 * dashboard/planner would hand out next as "Continue here" -- the same
 * recommendation, not a second, potentially-divergent guess at it. */
export async function findNextLesson(supabase, userId) {
  const { ordered, masteredIds } = await getOrderedLessonsAndMastery(supabase, userId);
  if (ordered.length === 0) return null;

  const alreadyCovered = await lessonsAlreadyCoveredElsewhere(supabase, userId, ordered, masteredIds);

  const next = ordered.find((l) => !masteredIds.has(l.id) && !alreadyCovered.has(l.id));
  if (!next) return null;
  const [tags, progress, edges] = await Promise.all([
    supabase.from("exercises").select("lesson_id, exercise_competencies(competency_id)")
      .in("lesson_id", ordered.map((l) => l.id)).eq("status", "published"),
    supabase.from("competency_progress").select("competency_id, status").eq("user_id", userId),
    supabase.from("competency_prerequisites").select("competency_id, prerequisite_id"),
  ]);
  for (const result of [tags, progress, edges]) if (result.error) throw result.error;
  return selectPrerequisiteLesson(next, ordered, tags.data, progress.data, edges.data);
}

/** Follow missing foundations back to a teachable lesson; cycles cannot recurse forever. */
export function selectPrerequisiteLesson(next, ordered, exercises = [], progress = [], edges = []) {
  const practiced = new Set(progress.filter((p) => (COMPETENCY_STATUS_RANK[p.status] ?? 0) >= 1).map((p) => p.competency_id));
  const tags = new Map();
  for (const ex of exercises) {
    const set = tags.get(ex.lesson_id) ?? new Set();
    for (const tag of ex.exercise_competencies ?? []) set.add(tag.competency_id);
    tags.set(ex.lesson_id, set);
  }
  function foundation(lesson, visited) {
    if (visited.has(lesson.id)) return null;
    const path = new Set([...visited, lesson.id]);
    const taught = tags.get(lesson.id) ?? new Set();
    for (const edge of edges) {
      if (!taught.has(edge.competency_id) || taught.has(edge.prerequisite_id) || practiced.has(edge.prerequisite_id)) continue;
      const source = ordered.find((l) => !path.has(l.id) && tags.get(l.id)?.has(edge.prerequisite_id));
      if (source) return foundation(source, path) ?? source;
    }
    return lesson;
  }
  return foundation(next, new Set()) ?? next;
}

/** Session selection changes the activity, never its mastery or review due date. */
export function recommendActivity({ lesson, minutes = 30, dueCount = 0, weakPatterns = [] }) {
  const budget = Number.isFinite(Number(minutes)) ? Math.max(1, Number(minutes)) : 30;
  const cards = Math.min(20, Math.max(1, Math.floor(budget / 2)), dueCount);
  if (cards > 0 && (weakPatterns.length > 0 || !lesson || budget < (lesson.estimated_minutes ?? 20))) {
    return { title: weakPatterns.length ? "Strengthen your foundations" : "A short retrieval session",
      description: `Review up to ${cards} due cards, about ${cards * 2} minutes.${weakPatterns.length ? ` Start with ${weakPatterns[0].pattern.title}.` : ""}`,
      href: `/practice?minutes=${budget}`, action: "Start focused review" };
  }
  if (weakPatterns[0]?.lesson && budget >= 10) {
    return { title: "Revisit a recurring difficulty", description: `Practice ${weakPatterns[0].pattern.title} in context. Pause when your time is up; your answers are saved.`,
      href: `/learn?lesson=${weakPatterns[0].lesson.id}`, action: "Practice this pattern" };
  }
  if (lesson) return { title: budget >= (lesson.estimated_minutes ?? 20) ? "Your next learning session" : "Make a little progress",
    description: budget >= (lesson.estimated_minutes ?? 20) ? `About ${lesson.estimated_minutes ?? 20} minutes for ${lesson.title}.` : `Spend ${budget} minutes on ${lesson.title}, then pause. Your answers are saved.`,
    href: `/learn?lesson=${lesson.id}`, action: "Open your lesson" };
  return { title: "Choose your next challenge", description: "Review your can-do evidence and choose a skill to maintain.", href: "/progress", action: "Explore your progress" };
}

/**
 * Phase 4/8 of the redesign brief: the planner's own competency-coverage
 * check (lessonsAlreadyCoveredElsewhere, below), exposed so other screens
 * stop treating lesson_progress as the sole authority on what a learner
 * has already demonstrated. The dashboard's "lessons mastered" stat and
 * the Learn tab's curriculum browser both used to show a never-attempted
 * lesson as plain "not started" even when every competency it teaches was
 * already genuinely demonstrated through other evidence -- the same class
 * of lesson_progress-primacy conflict this function's planner-side use
 * already fixes for lesson sequencing. Returns the set of lesson ids this
 * is true for, across the learner's own active enrollments; never writes
 * anything.
 */
export async function getAlreadyCoveredLessonIds(supabase, userId) {
  const { ordered, masteredIds } = await getOrderedLessonsAndMastery(supabase, userId);
  if (ordered.length === 0) return new Set();
  return lessonsAlreadyCoveredElsewhere(supabase, userId, ordered, masteredIds);
}

/**
 * Phase 4/7 of the redesign brief: `lesson_progress.is_mastered` alone is
 * no longer treated as the only reason a lesson can be skipped. A
 * competency can also already be 'demonstrated' or 'verified' through
 * genuinely independent evidence recorded elsewhere entirely -- a
 * different lesson's exercises, or a partner assessment (00035/00038) --
 * without this specific lesson ever having been attempted. Forcing that
 * lesson on the learner anyway would be the "unnecessary repetition of
 * demonstrated competencies" the brief explicitly warns against.
 *
 * This never writes anything, and never treats the skipped lesson as
 * mastered: `lesson_progress`/`is_mastered` for it is left exactly as-is
 * (still 'not_started', if the learner never touched it), so a learner who
 * later opens it directly from /learn still sees its real, honest state --
 * only the *planner's own recommendation* changes. A lesson with no
 * competency tags at all (most lessons predating the competency framework,
 * or any lesson whose content genuinely isn't captured by the tagged
 * competencies alone) is never eligible to be skipped this way: it must
 * still be mastered the old way, which is exactly the behavior this
 * function had before this change.
 *
 * `competency_prerequisites`-based gating is now applied (the redesign
 * brief's governing continuation message, item 2, had this table
 * populated -- see supabase/seed.sql -- after it sat at zero rows since
 * 00035 for exactly the reason this comment used to give: inventing
 * prerequisite relationships without real curriculum-design input would
 * have made the planner block progression on speculative data). A
 * competency's demonstrated/verified status now only counts toward
 * marking a lesson "already covered" if every one of its own
 * prerequisites has itself reached at least 'practiced' for this
 * learner -- see isCompetencyGenuinelyEstablished below. This guards
 * against a lesson being skipped on the strength of evidence that
 * bypassed the foundation the prerequisite graph says it actually needs
 * (e.g. a competency demonstrated through a partner assessment or a
 * different lesson's exercises that never happened to touch its
 * prerequisite at all).
 */
const COMPETENCY_STATUS_RANK = { not_started: 0, practiced: 1, demonstrated: 2, verified: 3 };

async function lessonsAlreadyCoveredElsewhere(supabase, userId, orderedLessons, masteredIds) {
  const candidateIds = orderedLessons.filter((l) => !masteredIds.has(l.id)).map((l) => l.id);
  if (candidateIds.length === 0) return new Set();

  const [{ data: taggedExercises }, { data: progressRows }, { data: prereqRows }] = await Promise.all([
    supabase
      .from("exercises")
      .select("lesson_id, exercise_competencies(competency_id)")
      .in("lesson_id", candidateIds)
      .eq("status", "published"),
    supabase.from("competency_progress").select("competency_id, status").eq("user_id", userId),
    supabase.from("competency_prerequisites").select("competency_id, prerequisite_id"),
  ]);

  const statusRankByCompetency = new Map(
    (progressRows ?? []).map((p) => [p.competency_id, COMPETENCY_STATUS_RANK[p.status] ?? 0])
  );
  const demonstratedIds = new Set(
    (progressRows ?? [])
      .filter((p) => p.status === "demonstrated" || p.status === "verified")
      .map((p) => p.competency_id)
  );

  const prerequisitesByCompetency = new Map();
  for (const row of prereqRows ?? []) {
    const list = prerequisitesByCompetency.get(row.competency_id) ?? [];
    list.push(row.prerequisite_id);
    prerequisitesByCompetency.set(row.competency_id, list);
  }

  function isCompetencyGenuinelyEstablished(competencyId) {
    if (!demonstratedIds.has(competencyId)) return false;
    const prereqs = prerequisitesByCompetency.get(competencyId) ?? [];
    return prereqs.every((p) => (statusRankByCompetency.get(p) ?? 0) >= COMPETENCY_STATUS_RANK.practiced);
  }

  const competenciesByLesson = new Map();
  for (const ex of taggedExercises ?? []) {
    const tags = ex.exercise_competencies ?? [];
    if (tags.length === 0) continue;
    const set = competenciesByLesson.get(ex.lesson_id) ?? new Set();
    for (const t of tags) set.add(t.competency_id);
    competenciesByLesson.set(ex.lesson_id, set);
  }

  const covered = new Set();
  for (const [lessonId, competencyIds] of competenciesByLesson) {
    if (competencyIds.size > 0 && [...competencyIds].every((id) => isCompetencyGenuinelyEstablished(id))) {
      covered.add(lessonId);
    }
  }
  return covered;
}

async function listExerciseIds(supabase, lessonId) {
  const { data } = await supabase
    .from("exercises")
    .select("id")
    .eq("lesson_id", lessonId)
    .eq("status", "published")
    .order("sort_order", { ascending: true });
  return (data ?? []).map((e) => e.id);
}

async function countDueFlashcards(supabase, userId) {
  const { count } = await supabase
    .from("flashcards")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .lte("due_at", new Date().toISOString());
  return count ?? 0;
}
