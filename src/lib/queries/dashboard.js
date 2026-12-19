import { ensureDailyAssignment } from "@/lib/planner";

const SKILLS = ["speaking", "listening", "reading", "writing", "grammar", "vocabulary", "pronunciation"];

/**
 * Loads everything the dashboard renders. Every number here comes from a
 * real query against the signed-in user's own rows (RLS-enforced) -- there
 * is no synthetic/fabricated progress anywhere in this app.
 */
export async function loadDashboardData(supabase, userId, timezone) {
  const [preferencesRes, assignment, enrollmentRes, mistakesRes] = await Promise.all([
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
  ]);

  const [completedLessonsRes, attemptsRes, dueFlashcardsRes, upcomingSessionsRes] = await Promise.all([
    supabase
      .from("lesson_progress")
      .select("id, lesson_id, completed_at, lessons(estimated_minutes, module_id, modules(week_number, title))")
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
  ]);

  for (const res of [preferencesRes, enrollmentRes, mistakesRes, completedLessonsRes, attemptsRes, dueFlashcardsRes]) {
    if (res.error) throw res.error;
  }

  const completedLessons = completedLessonsRes.data ?? [];
  const attempts = attemptsRes.data ?? [];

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

  const currentWeek = assignment?.lesson?.modules?.week_number ?? null;

  return {
    preferences: preferencesRes.data ?? null,
    assignment,
    enrollment: enrollmentRes.data ?? null,
    currentWeek,
    completedLessonsCount: completedLessons.length,
    completedExercisesCount: attempts.length,
    studyMinutes,
    dueFlashcardsCount: dueFlashcardsRes.count ?? 0,
    skillStats,
    weakestSkill,
    recentMistakes: mistakesRes.data ?? [],
    upcomingSessions: upcomingSessionsRes,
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
