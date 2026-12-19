export async function getUsageMetrics(supabase) {
  const { data, error } = await supabase.rpc("get_admin_usage_metrics").single();
  if (error) throw error;
  return data;
}

export async function listCourseTree(supabase) {
  const { data: courses } = await supabase
    .from("courses")
    .select("*, cefr_levels(code), modules(*, lessons(id, title, status, sort_order))")
    .order("sort_order");
  return courses ?? [];
}

export async function setContentStatus(supabase, table, id, status) {
  return supabase.from(table).update({ status }).eq("id", id);
}

export async function listReports(supabase) {
  const { data } = await supabase
    .from("reports")
    .select("*, reporter:profiles!reporter_id(display_name), reported:profiles!reported_user_id(display_name)")
    .order("created_at", { ascending: false });
  return data ?? [];
}

export async function updateReportStatus(supabase, id, status, reviewerId) {
  return supabase
    .from("reports")
    .update({ status, reviewed_by: reviewerId, reviewed_at: new Date().toISOString() })
    .eq("id", id);
}

export async function listAllResources(supabase) {
  const { data } = await supabase.from("curriculum_resources").select("*").order("provider");
  return data ?? [];
}

export async function createResource(supabase, values) {
  return supabase.from("curriculum_resources").insert(values);
}

export async function deleteResource(supabase, id) {
  return supabase.from("curriculum_resources").delete().eq("id", id);
}

export async function createCourse(supabase, values) {
  return supabase.from("courses").insert(values).select().single();
}

export async function createModule(supabase, values) {
  return supabase.from("modules").insert(values).select().single();
}

export async function createLesson(supabase, values) {
  return supabase.from("lessons").insert(values).select().single();
}
