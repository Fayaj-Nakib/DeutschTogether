import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {
  adminClient,
  createSignedInUser,
  deleteUser,
  hasTestCredentials,
} from "./helpers";

// Authorization/data-isolation tests against a *local* Supabase instance
// (`npx supabase start`). Required by PRD section 14/17: "Test
// authorization using at least two separate test accounts and an
// authorised administrator. Verify that cross-user data access is
// denied." These never touch a hosted/production project.

const skip = !hasTestCredentials();
if (skip) {
  console.warn(
    "Skipping RLS integration tests: no .env.test.local found. Run `npx supabase start` and copy .env.test.example to .env.test.local."
  );
}

describe.skipIf(skip)("Row Level Security and authorization", () => {
  const admin = adminClient();
  let userA; // learner
  let userB; // learner
  let userAdmin; // promoted to admin

  beforeAll(async () => {
    userA = await createSignedInUser(admin, { displayName: "Learner A" });
    userB = await createSignedInUser(admin, { displayName: "Learner B" });
    userAdmin = await createSignedInUser(admin, { displayName: "Admin User" });

    // Bootstrap the very first admin directly with the service-role key,
    // exactly as documented in docs/DEPLOYMENT.md -- there is no
    // self-service path to admin anywhere in the app.
    const { error } = await admin
      .from("user_roles")
      .upsert({ user_id: userAdmin.userId, role: "admin" }, { onConflict: "user_id" });
    if (error) throw error;
  }, 30000);

  afterAll(async () => {
    for (const u of [userA, userB, userAdmin]) {
      if (u) await deleteUser(admin, u.userId);
    }
  });

  it("auto-creates a profile and default preferences on signup", async () => {
    const { data: profile } = await userA.client.from("profiles").select("*").eq("id", userA.userId).single();
    expect(profile).toBeTruthy();
    expect(profile.display_name).toBe("Learner A");

    const { data: prefs } = await userA.client
      .from("learner_preferences")
      .select("*")
      .eq("user_id", userA.userId)
      .single();
    expect(prefs).toBeTruthy();
    expect(prefs.current_level_code).toBe("A1");
  });

  it("does not let a learner read another unrelated learner's profile", async () => {
    const { data } = await userA.client.from("profiles").select("*").eq("id", userB.userId);
    expect(data).toEqual([]);
  });

  it("isolates learner_preferences between users", async () => {
    await userA.client.from("learner_preferences").update({ available_minutes_per_day: 99 }).eq("user_id", userA.userId);
    const { data } = await userB.client.from("learner_preferences").select("*").eq("user_id", userA.userId);
    expect(data).toEqual([]);
  });

  it("isolates mistake_logs between users", async () => {
    await userA.client.from("mistake_logs").insert({
      user_id: userA.userId,
      skill_area: "grammar",
      description: "confused der/die/das",
    });
    const { data: bOwn } = await userB.client.from("mistake_logs").select("*");
    expect(bOwn).toEqual([]);

    const { data: aOwn } = await userA.client.from("mistake_logs").select("*");
    expect(aOwn.length).toBeGreaterThan(0);
  });

  it("rejects a user inserting a mistake log for someone else", async () => {
    const { error } = await userA.client.from("mistake_logs").insert({
      user_id: userB.userId,
      skill_area: "grammar",
      description: "spoofed row",
    });
    expect(error).toBeTruthy();
  });

  it("isolates exercise_attempts between users", async () => {
    const { data: exercise } = await admin.from("exercises").select("id").eq("status", "published").limit(1).single();

    await userA.client.from("exercise_attempts").insert({
      user_id: userA.userId,
      exercise_id: exercise.id,
      response: { index: 0 },
      is_correct: true,
      score: 10,
    });

    const { data: bView } = await userB.client.from("exercise_attempts").select("*").eq("user_id", userA.userId);
    expect(bView).toEqual([]);
  });

  // Independent assessment-attempt isolation (00007_assessments.sql):
  // a previous test's name claimed to cover assessment_answers but its
  // body never actually touched the assessments tables at all -- this
  // is the real coverage for assessment_attempts + assessment_answers,
  // exercising every policy in 00007 (owner rw on attempts, ownership-
  // via-attempt on answers) rather than assuming they work.
  it("isolates assessment_attempts and assessment_answers between users", async () => {
    const { data: assessment } = await admin
      .from("assessments")
      .select("id")
      .eq("status", "published")
      .limit(1)
      .single();
    const { data: question } = await admin
      .from("assessment_questions")
      .select("id")
      .eq("assessment_id", assessment.id)
      .limit(1)
      .single();

    const { data: attemptA, error: attemptAError } = await userA.client
      .from("assessment_attempts")
      .insert({ assessment_id: assessment.id, user_id: userA.userId })
      .select()
      .single();
    expect(attemptAError).toBeNull();

    const { error: answerAError } = await userA.client.from("assessment_answers").insert({
      attempt_id: attemptA.id,
      question_id: question.id,
      response: { text: "A's private answer" },
    });
    expect(answerAError).toBeNull();

    // B cannot see A's attempt or A's answer at all.
    const { data: bAttemptView } = await userB.client
      .from("assessment_attempts")
      .select("*")
      .eq("user_id", userA.userId);
    expect(bAttemptView).toEqual([]);

    const { data: bAnswerView } = await userB.client
      .from("assessment_answers")
      .select("*")
      .eq("attempt_id", attemptA.id);
    expect(bAnswerView).toEqual([]);

    // B cannot spoof an attempt row as belonging to A.
    const { error: spoofedAttemptError } = await userB.client
      .from("assessment_attempts")
      .insert({ assessment_id: assessment.id, user_id: userA.userId });
    expect(spoofedAttemptError).toBeTruthy();

    // B cannot attach an answer to A's attempt, even with B's own user_id
    // nowhere in the row -- the policy must check attempt ownership, not
    // just trust the caller.
    const { error: spoofedAnswerError } = await userB.client.from("assessment_answers").insert({
      attempt_id: attemptA.id,
      question_id: question.id,
      response: { text: "B trying to answer into A's attempt" },
    });
    expect(spoofedAnswerError).toBeTruthy();

    // A's own data is still readable to A.
    const { data: aOwnAnswers } = await userA.client
      .from("assessment_answers")
      .select("*")
      .eq("attempt_id", attemptA.id);
    expect(aOwnAnswers.length).toBe(1);
  });

  it("lets a learner enroll themselves directly, but not enroll someone else", async () => {
    const { data: course } = await admin.from("courses").select("id").eq("status", "published").limit(1).single();

    const { error: selfEnrollError } = await userA.client
      .from("enrollments")
      .upsert({ user_id: userA.userId, course_id: course.id }, { onConflict: "user_id,course_id" });
    expect(selfEnrollError).toBeNull();

    const { data: ownRow } = await userA.client
      .from("enrollments")
      .select("*")
      .eq("user_id", userA.userId)
      .eq("course_id", course.id);
    expect(ownRow?.length).toBe(1);

    const { error: spoofedEnrollError } = await userB.client
      .from("enrollments")
      .upsert({ user_id: userA.userId, course_id: course.id }, { onConflict: "user_id,course_id" });
    expect(spoofedEnrollError).toBeTruthy();

    await admin.from("enrollments").delete().eq("user_id", userA.userId).eq("course_id", course.id);
  });

  it("hides draft courses from learners but shows them to admins", async () => {
    const { data: level } = await admin.from("cefr_levels").select("id").eq("code", "A2").single();
    const { data: draftCourse, error: insertError } = await admin
      .from("courses")
      .insert({ cefr_level_id: level.id, title: "Draft A2 course (test)", status: "draft" })
      .select()
      .single();
    expect(insertError).toBeNull();

    const { data: learnerView } = await userA.client.from("courses").select("*").eq("id", draftCourse.id);
    expect(learnerView).toEqual([]);

    const { data: adminView } = await userAdmin.client.from("courses").select("*").eq("id", draftCourse.id);
    expect(adminView?.length).toBe(1);

    await admin.from("courses").delete().eq("id", draftCourse.id);
  });

  it("blocks ordinary users from granting themselves admin", async () => {
    const { error: directInsert } = await userA.client
      .from("user_roles")
      .upsert({ user_id: userA.userId, role: "admin" });
    expect(directInsert).toBeTruthy();

    const { error: rpcError } = await userA.client.rpc("promote_to_admin", { target_user: userA.userId });
    expect(rpcError).toBeTruthy();

    const { data: role } = await admin.from("user_roles").select("role").eq("user_id", userA.userId).maybeSingle();
    expect(role?.role ?? "learner").toBe("learner");
  });

  it("lets an existing admin promote another user via promote_to_admin", async () => {
    const { error } = await userAdmin.client.rpc("promote_to_admin", { target_user: userB.userId });
    expect(error).toBeNull();

    const { data: role } = await admin.from("user_roles").select("role").eq("user_id", userB.userId).single();
    expect(role.role).toBe("admin");

    // Clean up: demote so later tests see B as a plain learner again.
    await userAdmin.client.rpc("demote_admin", { target_user: userB.userId });
  });

  it("runs the private invitation flow: create group, invite, accept, then see each other's profile", async () => {
    const { data: group, error: groupError } = await userA.client
      .from("study_groups")
      .insert({ name: "Test Study Group", created_by: userA.userId })
      .select()
      .single();
    expect(groupError).toBeNull();

    await userA.client.from("group_members").insert({ group_id: group.id, user_id: userA.userId, role: "owner" });

    const { data: invite, error: inviteError } = await userA.client
      .from("group_invitations")
      .insert({ group_id: group.id, invited_by: userA.userId })
      .select()
      .single();
    expect(inviteError).toBeNull();

    // B cannot read the group yet (not a member).
    const { data: bGroupBefore } = await userB.client.from("study_groups").select("*").eq("id", group.id);
    expect(bGroupBefore).toEqual([]);

    // B previews and accepts via the token-based RPC (never via a raw SELECT on group_invitations).
    const { data: preview } = await userB.client.rpc("get_invitation_preview", { invite_token: invite.token });
    expect(preview?.[0]?.group_name).toBe("Test Study Group");

    const { error: acceptError } = await userB.client.rpc("accept_group_invitation", { invite_token: invite.token });
    expect(acceptError).toBeNull();

    const { data: bGroupAfter } = await userB.client.from("study_groups").select("*").eq("id", group.id);
    expect(bGroupAfter?.length).toBe(1);

    // Now that they are group-mates, each can see the other's (non-sensitive) profile.
    const { data: aProfileSeenByB } = await userB.client.from("profiles").select("display_name").eq("id", userA.userId);
    expect(aProfileSeenByB?.[0]?.display_name).toBe("Learner A");

    await admin.from("study_groups").delete().eq("id", group.id);
  });

  it("lets the invitee decline without joining the group", async () => {
    const { data: group } = await userA.client
      .from("study_groups")
      .insert({ name: "Decline Test Group", created_by: userA.userId })
      .select()
      .single();
    await userA.client.from("group_members").insert({ group_id: group.id, user_id: userA.userId, role: "owner" });

    const { data: invite } = await userA.client
      .from("group_invitations")
      .insert({ group_id: group.id, invited_by: userA.userId })
      .select()
      .single();

    const { error: declineError } = await userB.client.rpc("decline_group_invitation", { invite_token: invite.token });
    expect(declineError).toBeNull();

    const { data: refreshed } = await admin.from("group_invitations").select("status, responded_at").eq("id", invite.id).single();
    expect(refreshed.status).toBe("declined");
    expect(refreshed.responded_at).not.toBeNull();

    const { data: bGroup } = await userB.client.from("study_groups").select("*").eq("id", group.id);
    expect(bGroup).toEqual([]); // declining must never add membership

    await admin.from("study_groups").delete().eq("id", group.id);
  });

  it("rejects declining an already-expired invitation without recording a decline", async () => {
    const { data: group } = await userA.client
      .from("study_groups")
      .insert({ name: "Decline Expiry Group", created_by: userA.userId })
      .select()
      .single();
    await userA.client.from("group_members").insert({ group_id: group.id, user_id: userA.userId, role: "owner" });

    const { data: invite } = await userA.client
      .from("group_invitations")
      .insert({ group_id: group.id, invited_by: userA.userId })
      .select()
      .single();
    // Force it into the past directly -- the default is 7 days out, and
    // this function's own check is what we're testing, not the default.
    await admin.from("group_invitations").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("id", invite.id);

    const { error: declineError } = await userB.client.rpc("decline_group_invitation", { invite_token: invite.token });
    expect(declineError).toBeTruthy();

    const { data: notDeclined } = await admin.from("group_invitations").select("status").eq("id", invite.id).single();
    expect(notDeclined.status).not.toBe("declined");

    // decline_group_invitation()'s own rejection never persists the status
    // flip to 'expired' -- a raised exception rolls back every write made
    // earlier in the same call, including that one (see
    // 00019_invitation_expiry_persistence.sql). The flip only actually
    // commits through get_invitation_preview(), which never raises and is
    // always called first in the real UI flow before either button is
    // clickable (src/app/(app)/groups/page.js's AcceptInvite component).
    const { data: preview } = await userB.client.rpc("get_invitation_preview", { invite_token: invite.token });
    expect(preview[0].status).toBe("expired");

    const { data: refreshed } = await admin.from("group_invitations").select("status").eq("id", invite.id).single();
    expect(refreshed.status).toBe("expired");

    await admin.from("study_groups").delete().eq("id", group.id);
  });

  it("keeps session_feedback private to its author even within a shared group", async () => {
    const { data: group } = await userA.client
      .from("study_groups")
      .insert({ name: "Feedback Privacy Group", created_by: userA.userId })
      .select()
      .single();
    await userA.client.from("group_members").insert({ group_id: group.id, user_id: userA.userId, role: "owner" });
    await admin.from("group_members").insert({ group_id: group.id, user_id: userB.userId, role: "member" });

    const { data: session } = await userA.client
      .from("practice_sessions")
      .insert({ group_id: group.id, scheduled_at: new Date(Date.now() + 86400000).toISOString(), created_by: userA.userId })
      .select()
      .single();

    await userA.client.from("session_feedback").insert({ session_id: session.id, user_id: userA.userId, rating: 2, comments: "candid private note" });

    const { data: bView } = await userB.client.from("session_feedback").select("*").eq("session_id", session.id);
    expect(bView).toEqual([]);

    await admin.from("study_groups").delete().eq("id", group.id);
  });

  it("stops a blocked relationship from re-inviting each other into a new group", async () => {
    // Regression test for a real defect found during the beta-readiness
    // audit: blocking a user wrote a user_blocks row but nothing enforced
    // it anywhere. Fixed in 00013_enforce_user_blocks.sql.
    await userB.client.from("user_blocks").upsert({ blocker_id: userB.userId, blocked_id: userA.userId });

    const { data: group } = await userA.client
      .from("study_groups")
      .insert({ name: "Blocked Invite Group", created_by: userA.userId })
      .select()
      .single();
    await userA.client.from("group_members").insert({ group_id: group.id, user_id: userA.userId, role: "owner" });

    const { data: invite } = await userA.client
      .from("group_invitations")
      .insert({ group_id: group.id, invited_by: userA.userId })
      .select()
      .single();

    const { error: acceptError } = await userB.client.rpc("accept_group_invitation", { invite_token: invite.token });
    expect(acceptError).toBeTruthy();

    const { data: bGroupAfter } = await userB.client.from("study_groups").select("*").eq("id", group.id);
    expect(bGroupAfter).toEqual([]);

    await admin.from("user_blocks").delete().eq("blocker_id", userB.userId).eq("blocked_id", userA.userId);
    await admin.from("study_groups").delete().eq("id", group.id);
  });
});
