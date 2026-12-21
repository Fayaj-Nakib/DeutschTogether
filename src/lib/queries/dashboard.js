import { ensureDailyAssignment, getAlreadyCoveredLessonIds } from "@/lib/planner";
import { getWeakGrammarPatterns, RECURRING_MISTAKE_THRESHOLD } from "@/lib/queries/grammar";
import { getCompetencyOverview, COMPETENCY_MODE_LABEL } from "@/lib/queries/competencies";

const SKILLS = ["speaking", "listening", "reading", "writing", "grammar", "vocabulary", "pronunciation"];
const COMPETENCY_MODES = ["listening", "reading", "spoken_interaction", "spoken_production", "writing"];

const DASHBOARD_REMEDIATION_LIMIT = 3;

/**
 * Loads everything the dashboard renders. Every number here comes from a
 * real query against the signed-in user's own rows (RLS-enforced) -- there
 * is no synthetic/fabricated progress anywhere in this app.
 */
export async function loadDashboardData(supabase, userId, timezone) {
  const [preferencesRes, assignment, enrollmentRes, mistakesRes, alreadyCoveredIds, weakGrammarPatterns, competencyOverview] =
    await Promise.all([
      supabase.from("learner_preferences").select("*").eq("user_id", userId).maybeSingle(),
      ensureDailyAssignment(supabase, { userId, timezone }),
      supabase
        .from("enrollments")
        .select("id, status, courses(id, title, cefr_levels(code, title))")
        .eq("user_id", userId)
        .eq("status", "active")
        .limit(1)
        .maybeSingle(),
      supabase
        .from("mistake_logs")
        .select("id, skill_area, description, created_at")
        .eq("user_id", userId)
        .eq("resolved", false)
        .order("created_at", { ascending: false })
        .limit(5),
      // Phase 4/8: lessons the learner never attempted but whose
      // competencies are already genuinely demonstrated elsewhere -- the
      // same lesson_progress-primacy conflict already fixed for the
      // planner's own sequencing, now reflected in "lessons mastered" and
      // in today's assignment button label too. See
      // getAlreadyCoveredLessonIds' doc comment in src/lib/planner.js.
      getAlreadyCoveredLessonIds(supabase, userId),
      // Planner improvements, item 2 of the governing continuation message:
      // "automatic targeted remediation" -- getWeakGrammarPatterns already
      // existed (every pattern a learner keeps getting wrong, aggregated by
      // the underlying concept) but was only ever surfaced on the Progress
      // page, which a learner has to go looking for. Surfacing the top few
      // here puts it in the one screen every session actually starts from.
      getWeakGrammarPatterns(supabase, userId),
      // "Dashboard: ... competency progress" (the learner-experience
      // redesign's priority 3): the 27-item CEFR can-do map
      // (00035_competency_framework.sql) had a real UI surface on the
      // Progress page already, but nothing on the one screen a session
      // actually starts from. Distinct from skillStats below, which
      // measures raw exercise-attempt accuracy by skill tag -- this
      // measures how many real-world can-do statements have actually been
      // demonstrated (the mastery-ladder evidence model), a different and
      // complementary signal.
      getCompetencyOverview(supabase, userId),
    ]);

  const [completedLessonsRes, attemptsRes, dueFlashcardsRes, upcomingSessionsRes, assignmentProgressRes] =
    await Promise.all([
      // `status` alone only means every required activity was attempted --
      // it does not mean the learner passed (the confirmed "53% still
      // counted as completed" bug). "Lessons mastered" below counts
      // is_mastered specifically, not status.
      supabase
        .from("lesson_progress")
        .select(
          "id, lesson_id, status, is_mastered, completed_at, lessons(estimated_minutes, module_id, modules(week_number, title))"
        )
        .eq("user_id", userId)
        .eq("status", "completed"),
      supabase
        .from("exercise_attempts")
        .select("id, is_correct, score, exercise_id, exercises(skill)")
        .eq("user_id", userId),
      supabase
        .from("flashcards")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .lte("due_at", new Date().toISOString()),
      loadUpcomingSessions(supabase, userId),
      // Today's assigned lesson's own progress, so the dashboard's
      // "Start/Resume/Review lesson" button text reflects the lesson's
      // real mastery state -- daily_assignments.status itself is never
      // updated by any application code (it stays 'pending' forever), so
      // it was never a trustworthy source for this button's label.
      assignment?.lesson?.id
        ? supabase
            .from("lesson_progress")
            .select("status, is_mastered")
            .eq("user_id", userId)
            .eq("lesson_id", assignment.lesson.id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);

  for (const res of [preferencesRes, enrollmentRes, mistakesRes, completedLessonsRes, attemptsRes, dueFlashcardsRes, assignmentProgressRes]) {
    if (res.error) throw res.error;
  }

  const completedLessons = completedLessonsRes.data ?? [];
  const masteredLessons = completedLessons.filter((row) => row.is_mastered);
  const attempts = attemptsRes.data ?? [];

  // Study time is real time spent either way, so it's counted for every
  // attempted lesson, mastered or not -- only the "lessons mastered"
  // headline stat distinguishes attempted from actually passed.
  const studyMinutes = completedLessons.reduce(
    (sum, row) => sum + (row.lessons?.estimated_minutes ?? 0),
    0
  );

  const skillStats = Object.fromEntries(SKILLS.map((s) => [s, { attempts: 0, correct: 0 }]));
  for (const a of attempts) {
    const skill = a.exercises?.skill;
    if (skill && skillStats[skill]) {
      skillStats[skill].attempts += 1;
      if (a.is_correct) skillStats[skill].correct += 1;
    }
  }

  const weakestSkill = SKILLS.filter((s) => skillStats[s].attempts > 0).sort((a, b) => {
    const rateA = skillStats[a].correct / skillStats[a].attempts;
    const rateB = skillStats[b].correct / skillStats[b].attempts;
    return rateA - rateB;
  })[0];

  // Per-mode competency progress: how many of this mode's competencies
  // have reached 'demonstrated' or 'verified' (the independently-evidenced
  // statuses, never self-assessment alone -- see 00035_competency_
  // framework.sql), out of how many exist in that mode. A mode with zero
  // competencies seeded is omitted rather than shown as a misleading 0/0.
  const competencyProgressByMode = COMPETENCY_MODES.map((mode) => {
    const inMode = competencyOverview.filter((c) => c.mode === mode);
    const demonstrated = inMode.filter((c) => c.status === "demonstrated" || c.status === "verified").length;
    return { mode, label: COMPETENCY_MODE_LABEL[mode], demonstrated, total: inMode.length };
  }).filter((m) => m.total > 0);

  // Named currentUnit, not currentWeek: modules.week_number is a plain
  // sequence/unit-order number, not a literal calendar week, per
  // 00036_retention_and_curriculum_versioning.sql's own comment on that
  // column -- learning here is self-paced and mastery-gated, not
  // deadline-gated, so nothing in the UI should imply "you should be on
  // week N by now."
  const currentUnit = assignment?.lesson?.modules?.week_number ?? null;

  return {
    preferences: preferencesRes.data ?? null,
    assignment: {
      ...assignment,
      lessonProgress: assignmentProgressRes.data ?? null,
      alreadyCoveredElsewhere: assignment?.lesson?.id ? alreadyCoveredIds.has(assignment.lesson.id) : false,
    },
    enrollment: enrollmentRes.data ?? null,
    currentUnit,
    masteredLessonsCount: masteredLessons.length,
    // Separate from masteredLessonsCount on purpose: that stat means
    // "passed this lesson's own exercises" (is_mastered), honest and
    // unchanged. This one means "the skill is already demonstrated, just
    // not through this lesson" -- conflating them would misreport which
    // kind of evidence the learner actually has.
    demonstratedElsewhereCount: alreadyCoveredIds.size,
    attemptedLessonsCount: completedLessons.length,
    completedExercisesCount: attempts.length,
    studyMinutes,
    dueFlashcardsCount: dueFlashcardsRes.count ?? 0,
    skillStats,
    weakestSkill,
    competencyProgressByMode,
    competencyTotals: {
      demonstrated: competencyOverview.filter((c) => c.status === "demonstrated" || c.status === "verified").length,
      total: competencyOverview.length,
    },
    recentMistakes: mistakesRes.data ?? [],
    upcomingSessions: upcomingSessionsRes,
    // Only the genuinely recurring ones, and only the worst few -- this is
    // a "focus on this today" prompt, not a duplicate of the Progress
    // page's full, unfiltered list.
    remediationGrammarPatterns: weakGrammarPatterns
      .filter((p) => p.mistakeCount >= RECURRING_MISTAKE_THRESHOLD)
      .slice(0, DASHBOARD_REMEDIATION_LIMIT),
  };
}

async function loadUpcomingSessions(supabase, userId) {
  const { data: memberships, error: membershipsError } = await supabase
    .from("group_members")
    .select("group_id")
    .eq("user_id", userId)
    .eq("status", "active");
  if (membershipsError) throw membershipsError;

  const groupIds = (memberships ?? []).map((m) => m.group_id);
  if (groupIds.length === 0) return [];

  const { data, error } = await supabase
    .from("practice_sessions")
    .select("id, scheduled_at, duration_minutes, topic, status, study_groups(name)")
    .in("group_id", groupIds)
    .eq("status", "scheduled")
    .gte("scheduled_at", new Date().toISOString())
    .order("scheduled_at", { ascending: true })
    .limit(3);
  if (error) throw error;

  return data ?? [];
}
