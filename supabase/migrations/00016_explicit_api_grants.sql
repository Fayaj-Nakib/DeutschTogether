-- Explicit Data-API grants for every table and the handful of
-- SECURITY DEFINER functions that didn't already have one.
--
-- WHY THIS MIGRATION EXISTS (verified against Supabase's own changelog,
-- 2026-12-19): as of a platform-wide default change -- May 30 2026 for new
-- projects, October 30 2026 for all projects -- Supabase no longer
-- automatically grants select/insert/update/delete on a new public-schema
-- table to anon/authenticated/service_role. Every table in
-- supabase/migrations/00001-00015 was written and has only ever been
-- tested against the OLD default (local `supabase start` still seeds it,
-- which is why the full local test suite stayed green while this gap
-- existed). The hosted project just created for this app is newer than
-- that cutover, so without this migration, PostgREST would return
-- "permission denied for table ..." for every single query, regardless of
-- how correct the RLS policies already are -- Postgres checks table-level
-- GRANTs before RLS policies are ever consulted.
--
-- This migration does NOT use `alter default privileges` to restore the
-- old blanket auto-grant behavior project-wide. That would silently
-- re-apply full CRUD to anon/authenticated for every TABLE A FUTURE
-- MIGRATION CREATES, with no explicit review -- exactly the blanket
-- exposure Supabase moved away from, and exactly what "do not grant
-- unnecessary database privileges" rules out here. Instead, every grant
-- below is explicit, scoped to one role and one table, and matches
-- exactly what that table's existing RLS policies already allow -- no
-- more. A future migration that adds a table (or a function called from
-- an RLS policy or via `.rpc()`) must add its own explicit grants in the
-- same migration, the same way AGENTS.md's rule 2 already requires an
-- explicit RLS policy for every new table.
--
-- `anon` is granted nothing anywhere in this file. Every page that reads
-- or writes app data requires a signed-in session (confirmed: no route
-- outside the auth pages calls `.from(...)` at all), so the anon role has
-- no legitimate reason to reach any table in this schema.
--
-- `service_role` already bypasses RLS entirely (that's its whole purpose
-- for this app's test suites and the Edge Function's admin operations);
-- granting it full table access here does not change its effective
-- trust level, only its ability to reach these tables' rows at all under
-- the new default. One blanket statement covers it for every table that
-- exists today.
grant select, insert, update, delete on all tables in schema public to service_role;

-- `authenticated` grants below are scoped per table to exactly the verbs
-- that table's own RLS policies (00001-00015) already permit -- read each
-- table's policies before trusting this list if a new policy is ever
-- added without updating it to match.

-- Full CRUD: every one of these tables already has policies covering
-- select, insert, update and delete for authenticated users (either a
-- single `for all` owner/admin policy, or separate per-verb policies that
-- together cover all four).
grant select, insert, update, delete on
  public.profiles,
  public.learner_preferences,
  public.languages,
  public.cefr_levels,
  public.courses,
  public.modules,
  public.lessons,
  public.exercises,
  public.curriculum_resources,
  public.enrollments,
  public.lesson_progress,
  public.study_plans,
  public.daily_assignments,
  public.exercise_attempts,
  public.vocabulary,
  public.flashcards,
  public.flashcard_reviews,
  public.mistake_logs,
  public.study_groups,
  public.group_members,
  public.group_invitations,
  public.user_blocks,
  public.practice_sessions,
  public.session_participants,
  public.session_feedback,
  public.assessments,
  public.assessment_questions,
  public.assessment_attempts,
  public.assessment_answers,
  public.notifications
to authenticated;

-- user_roles: only ever read directly by the client (auth-provider.jsx
-- checks the signed-in user's own role); every write goes through
-- promote_to_admin()/demote_admin() (SECURITY DEFINER), never a direct
-- insert/update/delete from a client. Granting write here would add a
-- privilege no policy permits anyway (no insert/update/delete policy
-- exists on this table for a regular client) and no code uses -- skip it.
grant select on public.user_roles to authenticated;

-- reports: reporter can select/insert their own; only an admin can
-- update (status); nothing ever deletes a report (no delete policy
-- exists). Matches src/lib/queries/admin.js and src/lib/queries/groups.js.
grant select, insert, update on public.reports to authenticated;

-- user_feedback: self can select/insert; no update/delete policy exists
-- for this table at all.
grant select, insert on public.user_feedback to authenticated;

-- beta_invitations: deliberately zero grants for authenticated. Every
-- policy on this table is admin-only (00015_beta_invitations.sql), and
-- the app never queries it directly -- only through
-- list_beta_invitations()/invite_to_beta()/revoke_beta_invitation(),
-- which are SECURITY DEFINER and already explicitly granted EXECUTE.
-- A table grant here would be a privilege nothing in this app's RLS
-- design or frontend code uses.

-- ---------------------------------------------------------------------------
-- Function EXECUTE grants.
--
-- Supabase's function-level default (grant execute on functions `postgres`
-- creates in public, to anon/authenticated/service_role) is a separate
-- mechanism from the table/sequence change above and was not part of that
-- changelog -- so every function already explicitly granted in
-- 00009/00010/00015 was, and remains, redundant-but-harmless, and the
-- functions below have almost certainly been working on the new hosted
-- project via that same still-active default. They get an explicit grant
-- here anyway, for the same reason the table grants above are explicit
-- rather than assumed: this project's test suite can only run against the
-- local CLI stack (which has never been affected either way), so this
-- specific assumption about the hosted project's function defaults has
-- not been, and -- per this task's constraints -- cannot be, directly
-- exercised against it. Making it explicit removes the need to trust that
-- assumption at all.
--
-- is_admin() and is_group_member()/is_group_owner() are called from
-- *inside* RLS policy expressions on nearly every table above -- the
-- querying role (authenticated) needs EXECUTE on them for those policies
-- to evaluate, the same as calling any function in a WHERE clause.
-- promote_to_admin()/demote_admin() are called directly via `.rpc()` by a
-- signed-in client (see tests/integration/rls.test.js).
grant execute on function public.is_admin(uuid) to authenticated;
grant execute on function public.is_group_member(uuid, uuid) to authenticated;
grant execute on function public.is_group_owner(uuid, uuid) to authenticated;
grant execute on function public.promote_to_admin(uuid) to authenticated;
grant execute on function public.demote_admin(uuid) to authenticated;

-- set_updated_at() (trigger function) and handle_new_user() (fires on
-- auth.users insert, via Supabase's own internal Auth role) are never
-- invoked directly by anon/authenticated through the Data API, so neither
-- needs an EXECUTE grant here.

-- No sequences exist in this schema (every primary key is
-- `uuid default gen_random_uuid()`, not serial/identity) -- there is
-- nothing to grant. If a future migration adds a serial/identity column,
-- grant usage + select on that column's sequence to whichever role needs
-- to insert into that table, in the same migration that creates it.
