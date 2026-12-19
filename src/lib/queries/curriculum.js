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

  const { data: modules, error: modulesError } = await supabase
    .from("modules")
    .select("id, title, description, week_number, status, lessons(id, title, status, sort_order, estimated_minutes, skill_focus)")
    .eq("course_id", courseId)
    .order("week_number", { ascending: true });
  if (modulesError) throw modulesError;

  const { data: progressRows, error: progressError } = await supabase
    .from("lesson_progress")
    .select("lesson_id, status, score")
    .eq("user_id", userId);
  if (progressError) throw progressError;

  const progressByLesson = new Map((progressRows ?? []).map((p) => [p.lesson_id, p]));

  const modulesWithProgress = (modules ?? []).map((m) => ({
    ...m,
    lessons: (m.lessons ?? [])
      .slice()
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((l) => ({ ...l, progress: progressByLesson.get(l.id) ?? null })),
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

export async function getLessonDetail(supabase, lessonId) {
  const [lessonRes, exercisesRes, resourcesRes] = await Promise.all([
    supabase.from("lessons").select("*, modules(title, week_number, course_id)").eq("id", lessonId).single(),
    supabase.from("exercises").select("*").eq("lesson_id", lessonId).eq("status", "published").order("sort_order"),
    supabase.from("curriculum_resources").select("*").eq("lesson_id", lessonId),
  ]);
  if (lessonRes.error && lessonRes.error.code !== "PGRST116") throw lessonRes.error;
  if (exercisesRes.error) throw exercisesRes.error;
  if (resourcesRes.error) throw resourcesRes.error;
  return { lesson: lessonRes.data ?? null, exercises: exercisesRes.data ?? [], resources: resourcesRes.data ?? [] };
}

export async function recordAttempt(supabase, { userId, exerciseId, dailyAssignmentId, response, isCorrect, score }) {
  return supabase.from("exercise_attempts").insert({
    user_id: userId,
    exercise_id: exerciseId,
    daily_assignment_id: dailyAssignmentId ?? null,
    response,
    is_correct: isCorrect,
    score,
  });
}

export async function logMistake(supabase, { userId, exerciseId, skillArea, description }) {
  return supabase.from("mistake_logs").insert({
    user_id: userId,
    exercise_id: exerciseId,
    skill_area: skillArea,
    description,
  });
}

export async function markLessonProgress(supabase, { userId, lessonId, status, score }) {
  return supabase.from("lesson_progress").upsert(
    {
      user_id: userId,
      lesson_id: lessonId,
      status,
      score: score ?? null,
      started_at: new Date().toISOString(),
      completed_at: status === "completed" ? new Date().toISOString() : null,
    },
    { onConflict: "user_id,lesson_id" }
  );
}

export async function addVocabularyToFlashcards(supabase, userId, vocabularyIds) {
  if (!vocabularyIds?.length) return;
  const rows = vocabularyIds.map((vocabulary_id) => ({ user_id: userId, vocabulary_id }));
  return supabase.from("flashcards").upsert(rows, { onConflict: "user_id,vocabulary_id", ignoreDuplicates: true });
}
