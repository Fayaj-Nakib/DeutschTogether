-- Information-gap role isolation was DOM-only, not a real data boundary.
--
-- src/components/exercises/exercise-runner.jsx's InformationGapTask only
-- renders the chosen partner's card and never puts the other partner's
-- card in the React tree -- but the exercise's full `content` jsonb
-- (both content->'partnerA' and content->'partnerB', plus
-- content->'modelDialogue', which spells out both sides' filled-in
-- answers) was still sent to EVERY authenticated caller verbatim, because
-- "exercises: published visible to authenticated" (00003_curriculum.sql)
-- is a plain row-level policy: it can restrict which ROWS a caller sees,
-- not which parts of one row's jsonb column they see. Any authenticated
-- user -- the actual other partner, or anyone else -- could read the full
-- JSON for this exercise directly (e.g. via the REST API or browser
-- devtools' network tab) regardless of which role they picked in the UI,
-- or even without picking one at all. The DOM-level gating was real UX,
-- but it was never a confidentiality boundary.
--
-- Fix: a per-(user, exercise) role assignment, sticky once chosen (no
-- update/self-service-delete policy -- see below), plus two SECURITY
-- DEFINER functions that become the only path the client uses to read or
-- set that role and to read an information-gap exercise's content. Every
-- other exercise type is returned unfiltered by the same function, so
-- this migration changes nothing for the other ~95% of exercises;
-- src/lib/queries/curriculum.js's getLessonDetail() is updated in the
-- same commit to stop selecting content/correct_answer directly from
-- `exercises` and fetch them through get_lesson_exercise_content()
-- instead.

create table if not exists public.information_gap_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  exercise_id uuid not null references public.exercises (id) on delete cascade,
  role text not null check (role in ('A', 'B', 'alone')),
  chosen_at timestamptz not null default now(),
  unique (user_id, exercise_id)
);

create index if not exists idx_information_gap_roles_user on public.information_gap_roles (user_id);

alter table public.information_gap_roles enable row level security;

-- Select: the owner can see their own role choice (needed so the client
-- can tell "already chosen" apart from "not chosen yet" without a round
-- trip through a function); admins can see everyone's for support.
create policy "information_gap_roles: owner can read own" on public.information_gap_roles for select
  using (user_id = auth.uid() or public.is_admin());

-- Insert: in practice only ever reached via choose_information_gap_role()
-- below (SECURITY DEFINER, does its own validation), but written to be
-- safe on its own against a direct insert bypassing the function too --
-- the same "no privilege gained by calling the function instead of
-- inserting directly" standard 00035_competency_framework.sql uses for
-- record_partner_assessment() etc.
create policy "information_gap_roles: owner can insert own" on public.information_gap_roles for insert
  with check (user_id = auth.uid());

-- Deliberately NO update policy and NO delete policy for the owner: once
-- a role is chosen for a given exercise, it is permanent for that user,
-- by design, not an oversight. Self-service changes would let a single
-- curious user pick "Partner A", read that card, then switch to
-- "Partner B" and read that one too -- recreating the exact leak this
-- migration exists to close, just via two authenticated calls instead of
-- one. A row can still be removed by an admin (a genuine "I clicked the
-- wrong button" support case), the same admin-mediated-only pattern
-- AGENTS.md already uses for `user_roles` (no self-service promotion to
-- admin either).
create policy "information_gap_roles: admin can delete" on public.information_gap_roles for delete
  using (public.is_admin());

-- The local Supabase CLI stack auto-grants a new table broad privileges
-- (including UPDATE) to anon/authenticated/service_role at CREATE TABLE
-- time -- a local-dev convenience the hosted project's actual defaults
-- do NOT provide (the exact asymmetry 00016_explicit_api_grants.sql
-- documents and exists to correct). Revoking everything first and then
-- granting back only what is actually intended makes this table's real
-- privilege set explicit and identical in both environments, instead of
-- accidentally relying on a local-only default that would make local
-- testing of "no self-service update" meaningless (it would silently
-- pass locally for the wrong reason -- RLS blocking 0 rows -- while
-- still being enforced by an outright permission error on hosted).
revoke all on public.information_gap_roles from anon, authenticated;

-- Table-level grant matches exactly what the policies above allow: no
-- update privilege at all (there is no update policy for any role to use
-- it under), delete granted to `authenticated` because admins are also
-- `authenticated` at the Postgres-role level -- is_admin() is what
-- actually restricts a delete to admins, not a separate grantee role.
-- `anon` gets nothing, matching every other owner-scoped table in this
-- schema.
grant select, insert, delete on public.information_gap_roles to authenticated;

-- ---------------------------------------------------------------------------
-- filter_information_gap_content(): the one place that decides what an
-- information-gap exercise's content looks like for a given (possibly
-- null) role. Pure function of its two arguments, no table access -- kept
-- as its own function so both public RPCs below call the exact same
-- logic rather than duplicating it. Not meant to be called directly by a
-- client (nothing dangerous would happen if it were, since it reads
-- nothing itself, but EXECUTE is still revoked from authenticated below
-- for the same "state the real access path explicitly" reason
-- 00035_competency_framework.sql revokes it on
-- recompute_competency_progress_for()).
--
-- role = null       -- not chosen yet: strip both partner cards and the
--                       model dialogue (which would otherwise spoil the
--                       gap for whichever role is picked next).
-- role = 'A' / 'B'  -- real two-partner mode: keep only that role's own
--                       card; strip the other partner's card and the
--                       model dialogue (which spells out both sides'
--                       filled-in answers).
-- role = 'alone'    -- solo practice: no second real person to protect
--                       anything from, so return the full content,
--                       exactly as InformationGapTask's "practicing
--                       alone" path already assumed client-side.
-- ---------------------------------------------------------------------------
create or replace function public.filter_information_gap_content(p_content jsonb, p_role text)
returns jsonb
language plpgsql
immutable
as $$
begin
  if p_role = 'alone' then
    return p_content;
  elsif p_role = 'A' then
    return p_content - 'partnerB' - 'modelDialogue' - 'modelDialogueEn';
  elsif p_role = 'B' then
    return p_content - 'partnerA' - 'modelDialogue' - 'modelDialogueEn';
  else
    return p_content - 'partnerA' - 'partnerB' - 'modelDialogue' - 'modelDialogueEn';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- get_lesson_exercise_content(): returns every published exercise's
-- content/correct_answer for one lesson, with an information-gap
-- exercise's content filtered by the caller's own already-chosen role
-- (or the "not chosen yet" filtering if they have none). This is now the
-- only way src/lib/queries/curriculum.js's getLessonDetail() fetches
-- those two columns -- its main `exercises` select no longer includes
-- them at all, so there is no second code path that still leaks the
-- unfiltered jsonb.
--
-- SECURITY DEFINER so it can read `information_gap_roles` for the
-- caller's own role (RLS on that table already allows this for the
-- owner, so no privilege is actually gained -- SECURITY DEFINER here is
-- only to let one function read both `exercises` and
-- `information_gap_roles` in a single round trip), but it re-checks
-- "published or admin" itself rather than relying on being invoked from
-- inside an already-RLS-filtered caller context, since SECURITY DEFINER
-- bypasses RLS entirely.
-- ---------------------------------------------------------------------------
create or replace function public.get_lesson_exercise_content(p_lesson_id uuid)
returns table (exercise_id uuid, content jsonb, correct_answer jsonb)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'must be signed in';
  end if;

  return query
  select
    e.id,
    case
      when e.type = 'speaking_prompt' and e.content ->> 'taskType' = 'information_gap' then
        public.filter_information_gap_content(
          e.content,
          (select igr.role from public.information_gap_roles igr
            where igr.user_id = v_user and igr.exercise_id = e.id)
        )
      else
        e.content
    end,
    e.correct_answer
  from public.exercises e
  where e.lesson_id = p_lesson_id
    and (e.status = 'published' or public.is_admin());
end;
$$;

-- ---------------------------------------------------------------------------
-- choose_information_gap_role(): the only way a role is ever written.
-- Sticky by design (see the table's comment above): `on conflict do
-- nothing` means a second call with a *different* role than the one
-- already on file is silently a no-op, not an error and not a switch --
-- the function then reads back and returns content filtered by whatever
-- role is actually persisted (the new one, or the pre-existing one),
-- never by the role that was requested-but-rejected this call. This
-- mirrors, in the function body, the same stickiness the missing
-- update/delete-for-owner policies already enforce at the RLS layer --
-- defense in depth, not the only place this is enforced.
-- ---------------------------------------------------------------------------
create or replace function public.choose_information_gap_role(p_exercise_id uuid, p_role text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_content jsonb;
  v_status text;
  v_effective_role text;
begin
  if v_user is null then
    raise exception 'must be signed in';
  end if;
  if p_role not in ('A', 'B', 'alone') then
    raise exception 'invalid role: %', p_role;
  end if;

  select content, status into v_content, v_status
  from public.exercises
  where id = p_exercise_id;

  if v_content is null then
    raise exception 'exercise not found';
  end if;
  if v_status <> 'published' and not public.is_admin() then
    raise exception 'exercise not found';
  end if;
  if v_content ->> 'taskType' is distinct from 'information_gap' then
    raise exception 'exercise is not an information-gap task';
  end if;

  insert into public.information_gap_roles (user_id, exercise_id, role)
  values (v_user, p_exercise_id, p_role)
  on conflict (user_id, exercise_id) do nothing;

  select role into v_effective_role
  from public.information_gap_roles
  where user_id = v_user and exercise_id = p_exercise_id;

  return public.filter_information_gap_content(v_content, v_effective_role);
end;
$$;

revoke execute on function
  public.filter_information_gap_content(jsonb, text),
  public.get_lesson_exercise_content(uuid),
  public.choose_information_gap_role(uuid, text)
from public, anon;

revoke execute on function public.filter_information_gap_content(jsonb, text) from authenticated;

grant execute on function
  public.get_lesson_exercise_content(uuid),
  public.choose_information_gap_role(uuid, text)
to authenticated;
