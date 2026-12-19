export async function getUsageMetrics(supabase) {
  const { data, error } = await supabase.rpc("get_admin_usage_metrics").single();
  if (error) throw error;
  return data;
}

export async function listBetaInvitations(supabase) {
  const { data, error } = await supabase.rpc("list_beta_invitations");
  if (error) throw error;
  return data ?? [];
}

export async function inviteToBeta(supabase, email, note) {
  const { data, error } = await supabase.rpc("invite_to_beta", { invite_email: email, invite_note: note || null });
  return { data, error };
}

export async function revokeBetaInvitation(supabase, email) {
  return supabase.rpc("revoke_beta_invitation", { invite_email: email });
}

export async function listCourseTree(supabase) {
  const { data, error } = await supabase
    .from("courses")
    .select("*, cefr_levels(code), modules(*, lessons(id, title, status, sort_order))")
    .order("sort_order");
  if (error) throw error;
  return data ?? [];
}

export async function setContentStatus(supabase, table, id, status) {
  return supabase.from(table).update({ status }).eq("id", id);
}

export async function listReports(supabase) {
  const { data, error } = await supabase
    .from("reports")
    .select("*, reporter:profiles!reporter_id(display_name), reported:profiles!reported_user_id(display_name)")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function updateReportStatus(supabase, id, status, reviewerId) {
  return supabase
    .from("reports")
    .update({ status, reviewed_by: reviewerId, reviewed_at: new Date().toISOString() })
    .eq("id", id);
}

export async function listAllResources(supabase) {
  const { data, error } = await supabase.from("curriculum_resources").select("*").order("provider");
  if (error) throw error;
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
