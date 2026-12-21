const EXPORT_TABLES = [
  "profiles",
  "learner_preferences",
  "enrollments",
  "lesson_progress",
  "daily_assignments",
  "exercise_attempts",
  "flashcards",
  "flashcard_reviews",
  "mistake_logs",
  "vocabulary", // only the learner's own custom words, per RLS
  "assessment_attempts",
  "user_feedback",
  "study_plans",
  "competency_evidence",
  "competency_progress",
  "information_gap_roles",
  "notifications",
  "group_members",
  "session_participants",
  "session_feedback",
  "user_blocks",
  "reports",
  "study_groups",
  "practice_sessions",
];

// Stay below the Data API row cap and use stable ordering across pages.
async function readAll(makeQuery, orderColumn = "id") {
  const rows = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await makeQuery().order(orderColumn).range(offset, offset + pageSize - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < pageSize) return rows;
  }
}

/** Export accessible personal records, explicitly scoped even for an admin. */
export async function exportUserData(supabase, userId) {
  const result = { exportedAt: new Date().toISOString(), userId };

  // Most tables key ownership by `user_id`; `profiles` keys by `id`; and
  // `vocabulary` (custom words only, enforced by RLS) keys by `owner_id`.
  // Found during the beta-readiness audit: this previously always queried
  // `user_id` for every table, which is not a real column on `vocabulary`
  // -- the query silently failed and custom vocabulary was missing from
  // every export with no error shown to the user.
  const OWNER_COLUMN = {
    profiles: "id", vocabulary: "owner_id", user_blocks: "blocker_id",
    reports: "reporter_id", study_groups: "created_by", practice_sessions: "created_by",
  };

  for (const table of EXPORT_TABLES) {
    const column = OWNER_COLUMN[table] ?? "user_id";
    result[table] = await readAll(
      () => supabase.from(table).select("*").eq(column, userId),
      table === "learner_preferences" ? "user_id" : "id"
    );
  }

  result.assessment_answers = await readAll(() => supabase
    .from("assessment_answers")
    .select("*, assessment_attempts!inner(user_id)")
    .eq("assessment_attempts.user_id", userId));
  for (const answer of result.assessment_answers) delete answer.assessment_attempts;

  return result;
}

export function downloadJson(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Calls the delete-account Edge Function (see supabase/functions/delete-account). */
export async function deleteAccount(supabase) {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData?.session?.access_token;
  return supabase.functions.invoke("delete-account", {
    body: { confirm: "DELETE" },
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
}
