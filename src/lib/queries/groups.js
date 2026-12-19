export async function listMyGroups(supabase, userId) {
  const { data: memberships, error } = await supabase
    .from("group_members")
    .select("group_id, role, status, study_groups(id, name, description, created_by, created_at)")
    .eq("user_id", userId)
    .eq("status", "active");
  if (error) throw error;
  return (memberships ?? []).map((m) => ({ ...m.study_groups, myRole: m.role }));
}

export async function createGroup(supabase, userId, values) {
  const { data: group, error } = await supabase
    .from("study_groups")
    .insert({ name: values.name, description: values.description || null, created_by: userId })
    .select()
    .single();
  if (error) return { error };

  const { error: memberError } = await supabase
    .from("group_members")
    .insert({ group_id: group.id, user_id: userId, role: "owner" });

  return { data: group, error: memberError };
}

export async function getGroupDetail(supabase, groupId) {
  const [groupRes, membersRes, invitationsRes, sessionsRes] = await Promise.all([
    supabase.from("study_groups").select("*").eq("id", groupId).single(),
    supabase.from("group_members").select("id, user_id, role, status, joined_at, profiles(display_name, avatar_emoji)").eq("group_id", groupId),
    supabase.from("group_invitations").select("*").eq("group_id", groupId).order("created_at", { ascending: false }),
    supabase
      .from("practice_sessions")
      .select("*, session_participants(user_id, rsvp_status, attended)")
      .eq("group_id", groupId)
      .order("scheduled_at", { ascending: true }),
  ]);
  // .single() on study_groups legitimately errors with PGRST116 ("no rows")
  // when the group doesn't exist or RLS hides it -- that is a real "not
  // found" the page already handles, not a failure to surface.
  if (groupRes.error && groupRes.error.code !== "PGRST116") throw groupRes.error;
  for (const res of [membersRes, invitationsRes, sessionsRes]) {
    if (res.error) throw res.error;
  }
  return {
    group: groupRes.data ?? null,
    members: membersRes.data ?? [],
    invitations: invitationsRes.data ?? [],
    sessions: sessionsRes.data ?? [],
  };
}

export async function createInvitation(supabase, groupId, invitedBy, email) {
  return supabase
    .from("group_invitations")
    .insert({ group_id: groupId, invited_by: invitedBy, invited_email: email || null })
    .select()
    .single();
}

export async function leaveGroup(supabase, groupId, userId) {
  return supabase.from("group_members").update({ status: "left" }).eq("group_id", groupId).eq("user_id", userId);
}

export async function createSession(supabase, groupId, userId, values) {
  return supabase
    .from("practice_sessions")
    .insert({
      group_id: groupId,
      created_by: userId,
      scheduled_at: new Date(values.scheduledAt).toISOString(),
      duration_minutes: values.durationMinutes,
      topic: values.topic || null,
    })
    .select()
    .single();
}

export async function setRsvp(supabase, sessionId, userId, rsvpStatus) {
  return supabase
    .from("session_participants")
    .upsert({ session_id: sessionId, user_id: userId, rsvp_status: rsvpStatus }, { onConflict: "session_id,user_id" });
}

export async function submitSessionFeedback(supabase, sessionId, userId, values) {
  return supabase
    .from("session_feedback")
    .upsert({ session_id: sessionId, user_id: userId, rating: values.rating, comments: values.comments || null }, { onConflict: "session_id,user_id" });
}

export async function submitReport(supabase, reporterId, values, target) {
  return supabase.from("reports").insert({
    reporter_id: reporterId,
    reason: values.reason,
    description: values.description || null,
    ...target,
  });
}

export async function blockUser(supabase, blockerId, blockedId) {
  return supabase.from("user_blocks").upsert({ blocker_id: blockerId, blocked_id: blockedId }, { onConflict: "blocker_id,blocked_id" });
}
