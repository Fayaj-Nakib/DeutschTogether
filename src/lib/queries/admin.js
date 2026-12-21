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

/**
 * Authorizes the email on the beta allow-list AND genuinely attempts to
 * send a real invitation email, via the send-beta-invitation Edge
 * Function (see supabase/functions/send-beta-invitation, which itself
 * calls the invite_to_beta() RPC for the allow-list half). Item 7 of the
 * governing continuation message ("remove obsolete active learning
 * mechanisms") -- this file used to also export a thin inviteToBeta()
 * wrapper calling that same RPC directly, superseded by this function
 * once the admin UI needed to actually send mail, not just allow-list an
 * email. Confirmed genuinely unused anywhere in the app or test suite
 * (only this file's own now-removed export ever referenced it) before
 * removing it -- the RPC itself is unaffected and still called by the
 * Edge Function and by tests/integration/beta-invitations.test.js
 * directly. This is the only path that can actually notify the
 * learner -- but it can still fail to deliver (no SMTP provider
 * configured, provider outage, etc.), so always check `data.emailSent`:
 * `error` is only set for a request-level failure (not an admin, bad
 * email, rate-limited); a provider-level send failure comes back as a
 * normal 200 with `emailSent: false` and a human-readable `error` string,
 * alongside the now-authorized `invitation` row, so the allow-list
 * authorization still succeeds even when the email doesn't.
 */
export async function sendBetaInvitation(supabase, email, note) {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData?.session?.access_token;
  const { data, error } = await supabase.functions.invoke("send-beta-invitation", {
    body: {
      email,
      note: note || null,
      redirectTo: typeof window !== "undefined" ? `${window.location.origin}/reset-password` : undefined,
    },
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  return { data, error };
}

export async function revokeBetaInvitation(supabase, email) {
  return supabase.rpc("revoke_beta_invitation", { invite_email: email });
}

/**
 * The three class-scale registration modes (supabase/migrations/
 * 00043_registration_modes.sql): 'invite_only' (today's exact allow-list
 * behaviour -- kept for an admin who wants to go back to it),
 * 'link' (the default -- the allow-list still works, plus any signup
 * carrying a valid registration link token), 'open' (no gate at all).
 */
export async function getAdminRegistrationMode(supabase) {
  const { data, error } = await supabase.rpc("get_registration_mode");
  if (error) throw error;
  return data;
}

export async function setRegistrationMode(supabase, mode) {
  return supabase.rpc("set_registration_mode", { new_mode: mode });
}

export async function listRegistrationLinks(supabase) {
  const { data, error } = await supabase.rpc("list_registration_links");
  if (error) throw error;
  return data ?? [];
}

/**
 * expiresAt: an ISO string or null (no expiry). maxUses: a positive
 * integer or null (unlimited).
 */
export async function createRegistrationLink(supabase, label, expiresAt, maxUses) {
  const { data, error } = await supabase.rpc("create_registration_link", {
    link_label: label,
    link_expires_at: expiresAt || null,
    link_max_uses: maxUses || null,
  });
  if (error) throw error;
  return data;
}

export async function revokeRegistrationLink(supabase, token) {
  return supabase.rpc("revoke_registration_link", { link_token: token });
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
