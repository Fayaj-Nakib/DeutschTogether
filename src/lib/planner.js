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

async function findNextLesson(supabase, userId) {
  const { data: enrollments } = await supabase
    .from("enrollments")
    .select("course_id")
    .eq("user_id", userId)
    .eq("status", "active");

  const courseIds = (enrollments ?? []).map((e) => e.course_id);
  if (courseIds.length === 0) return null;

  const { data: modules } = await supabase
    .from("modules")
    .select("id, week_number, course_id")
    .in("course_id", courseIds)
    .eq("status", "published")
    .order("week_number", { ascending: true });

  if (!modules?.length) return null;

  const { data: lessons } = await supabase
    .from("lessons")
    .select("id, sort_order, module_id")
    .in(
      "module_id",
      modules.map((m) => m.id)
    )
    .eq("status", "published")
    .order("sort_order", { ascending: true });

  if (!lessons?.length) return null;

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
  const ordered = [...lessons].sort((a, b) => {
    const mA = moduleOrder.get(a.module_id) ?? 0;
    const mB = moduleOrder.get(b.module_id) ?? 0;
    if (mA !== mB) return mA - mB;
    return a.sort_order - b.sort_order;
  });

  const next = ordered.find((l) => !masteredIds.has(l.id));
  return next ?? ordered[ordered.length - 1] ?? null;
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
