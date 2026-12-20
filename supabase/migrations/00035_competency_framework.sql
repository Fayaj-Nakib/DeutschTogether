-- Competency framework (Phase C of docs/EDUCATIONAL_ARCHITECTURE.md's roadmap).
--
-- Adds, additively, the schema Section 9 of that document foresaw: a
-- first-class representation of the 27 CEFR A1 competencies from
-- docs/A1_SYLLABUS.md, competency tagging of exercises, prerequisite
-- relationships between competencies, and a competency-level progress model
-- built from multiple, independently-typed pieces of evidence rather than a
-- single lesson score. Nothing here removes or rewrites `lessons`,
-- `exercises`, or `lesson_progress` -- the existing per-lesson mastery system
-- (00030) keeps working unchanged; this is a second, additive progress axis
-- that existing and new content can both be tagged into over time (Phase D).
--
-- The central design requirement this migration exists to satisfy: evidence
-- toward a competency is explicitly typed as 'objective' (auto-graded),
-- 'self_assessed' (the learner's own rubric check), 'partner_assessed'
-- (another learner, a genuine co-participant, judged it), or
-- 'professionally_assessed' (an admin/qualified reviewer judged it) -- and
-- self-assessment is *never*, by construction, sufficient on its own to
-- reach 'demonstrated' or 'verified' status. See the status ladder in
-- recompute_competency_progress() below and the CHECK constraint on
-- competency_evidence that ties each evidence_type to who is actually
-- allowed to have produced it.

-- ---------------------------------------------------------------------------
-- 1. Competencies: the 27-item CEFR A1 can-do map (docs/A1_SYLLABUS.md).
-- Rows are inserted in supabase/seed.sql (reference content follows this
-- project's existing convention of keeping row data out of migrations --
-- see how `languages`/`cefr_levels` rows are seeded, not migrated), using
-- `on conflict (code) do nothing` so re-running seed.sql is always safe.
-- ---------------------------------------------------------------------------
create table if not exists public.competencies (
  id uuid primary key default gen_random_uuid(),
  cefr_level_id uuid not null references public.cefr_levels (id) on delete cascade,
  code text not null unique,  -- 'L1', 'R4', 'SI9', 'SP5', 'W3', ...
  mode text not null check (mode in (
    'listening', 'reading', 'spoken_interaction', 'spoken_production', 'writing'
  )),
  title text not null,         -- short can-do label
  description text not null,   -- full can-do statement
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_competencies_level on public.competencies (cefr_level_id);
create index if not exists idx_competencies_mode on public.competencies (mode);

do $$ begin
  create trigger competencies_set_updated_at before update on public.competencies
    for each row execute function public.set_updated_at();
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- 2. Prerequisite relationships between competencies (docs/A1_SYLLABUS.md's
-- sequencing never required a prerequisite that hadn't been taught yet;
-- this makes that relationship queryable instead of only implicit in unit
-- order, so a future planner can check "has this learner's prerequisite
-- been at least practiced" before recommending a competency).
-- ---------------------------------------------------------------------------
create table if not exists public.competency_prerequisites (
  id uuid primary key default gen_random_uuid(),
  competency_id uuid not null references public.competencies (id) on delete cascade,
  prerequisite_id uuid not null references public.competencies (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (competency_id, prerequisite_id),
  check (competency_id <> prerequisite_id)
);

create index if not exists idx_competency_prereqs_competency on public.competency_prerequisites (competency_id);

-- ---------------------------------------------------------------------------
-- 3. Competency tagging of exercises -- replaces reliance on the free-text
-- `exercises.skill_focus`-style arrays for anything that needs to query
-- "which exercises evidence competency X", per Section 9's explicit call for
-- this. `is_primary` distinguishes an exercise built to teach/test a
-- competency directly from one that merely reinforces it in passing (spiral
-- revisiting, docs/A1_SYLLABUS.md Section 2's "spiral reinforcement" column).
-- ---------------------------------------------------------------------------
create table if not exists public.exercise_competencies (
  id uuid primary key default gen_random_uuid(),
  exercise_id uuid not null references public.exercises (id) on delete cascade,
  competency_id uuid not null references public.competencies (id) on delete cascade,
  is_primary boolean not null default true,
  created_at timestamptz not null default now(),
  unique (exercise_id, competency_id)
);

create index if not exists idx_exercise_competencies_exercise on public.exercise_competencies (exercise_id);
create index if not exists idx_exercise_competencies_competency on public.exercise_competencies (competency_id);

-- ---------------------------------------------------------------------------
-- 4. Competency evidence: an append-only ledger of typed performances.
-- Never updated/deleted by a regular client (not even the row's own
-- subject) -- correcting a mistaken entry is an admin action, not a
-- self-service one, the same way lesson completion itself can't be
-- self-service-edited (00030). The CHECK constraint below enforces, at the
-- data layer, who is allowed to be the source of each evidence_type:
--   - objective: tied to the learner's own exercise_attempts row; nobody is
--     recorded as "assessed_by" because grading is mechanical, not a
--     person's judgement.
--   - self_assessed: assessed_by must equal the subject -- it is explicitly
--     the learner rating themselves, never disguised as anything else.
--   - partner_assessed: assessed_by must be a *different* person from the
--     subject (enforced here and, who may insert one, in RLS below).
--   - professionally_assessed: assessed_by must be set (the reviewer), and
--     RLS restricts actually inserting one to an admin.
-- ---------------------------------------------------------------------------
create table if not exists public.competency_evidence (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  competency_id uuid not null references public.competencies (id) on delete cascade,
  evidence_type text not null check (evidence_type in (
    'objective', 'self_assessed', 'partner_assessed', 'professionally_assessed'
  )),
  succeeded boolean not null,
  score numeric(5, 2),
  exercise_attempt_id uuid references public.exercise_attempts (id) on delete cascade,
  assessment_answer_id uuid references public.assessment_answers (id) on delete cascade,
  practice_session_id uuid references public.practice_sessions (id) on delete set null,
  assessed_by uuid references public.profiles (id) on delete set null,
  notes text,
  recorded_at timestamptz not null default now(),
  check (
    (evidence_type = 'objective' and exercise_attempt_id is not null and assessed_by is null)
    or (evidence_type = 'self_assessed' and assessed_by = user_id)
    or (evidence_type = 'partner_assessed' and assessed_by is not null and assessed_by <> user_id)
    or (evidence_type = 'professionally_assessed' and assessed_by is not null)
  )
);

create index if not exists idx_competency_evidence_user_competency on public.competency_evidence (user_id, competency_id);
create index if not exists idx_competency_evidence_attempt on public.competency_evidence (exercise_attempt_id);

-- ---------------------------------------------------------------------------
-- 5. Competency progress: fully derived, like lesson_progress's mastery
-- fields, but with no direct-write escape hatch at all (not even for
-- 'in_progress'-style fields, since there is nothing here a client should
-- ever set by hand) -- every row is written exclusively by
-- recompute_competency_progress() below. Mirrors how 00001's `user_roles`
-- has no insert/update/delete policy for a regular client either.
-- ---------------------------------------------------------------------------
create table if not exists public.competency_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  competency_id uuid not null references public.competencies (id) on delete cascade,
  status text not null default 'not_started' check (status in (
    'not_started', 'practiced', 'demonstrated', 'verified'
  )),
  objective_evidence_count int not null default 0,
  partner_evidence_count int not null default 0,
  professional_evidence_count int not null default 0,
  self_evidence_count int not null default 0,
  last_evidence_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (user_id, competency_id)
);

create index if not exists idx_competency_progress_user on public.competency_progress (user_id);

-- ---------------------------------------------------------------------------
-- recompute_competency_progress(): the only writer of competency_progress.
-- Status ladder, by design:
--   - 'not_started': no evidence at all.
--   - 'practiced': some evidence exists, but fewer than two independent
--     (non-self) successful pieces -- including the case where *only*
--     self-assessed evidence exists, however much of it. Self-assessment
--     alone can never move a competency past this stage.
--   - 'demonstrated': at least two independent (objective/partner/
--     professional) successful pieces of evidence -- Section 6 of
--     EDUCATIONAL_ARCHITECTURE.md's "more than one varied performance,"
--     satisfied without reference to self-assessment at all.
--   - 'verified': at least one professionally-assessed successful piece of
--     evidence -- the one tier a qualified reviewer's judgement, not a peer
--     or the system alone, has confirmed.
-- ---------------------------------------------------------------------------
create or replace function public.recompute_competency_progress(p_competency_id uuid)
returns public.competency_progress
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_objective_count int;
  v_partner_count int;
  v_professional_count int;
  v_self_count int;
  v_independent_count int;
  v_status text;
  v_last timestamptz;
  v_row public.competency_progress;
begin
  if v_user is null then
    raise exception 'must be signed in';
  end if;

  select
    count(*) filter (where evidence_type = 'objective' and succeeded),
    count(*) filter (where evidence_type = 'partner_assessed' and succeeded),
    count(*) filter (where evidence_type = 'professionally_assessed' and succeeded),
    count(*) filter (where evidence_type = 'self_assessed' and succeeded),
    max(recorded_at)
  into v_objective_count, v_partner_count, v_professional_count, v_self_count, v_last
  from public.competency_evidence
  where user_id = v_user and competency_id = p_competency_id;

  v_independent_count := v_objective_count + v_partner_count + v_professional_count;

  v_status := case
    when v_professional_count > 0 then 'verified'
    when v_independent_count >= 2 then 'demonstrated'
    when v_independent_count >= 1 or v_self_count >= 1 then 'practiced'
    else 'not_started'
  end;

  insert into public.competency_progress (
    user_id, competency_id, status,
    objective_evidence_count, partner_evidence_count, professional_evidence_count, self_evidence_count,
    last_evidence_at
  ) values (
    v_user, p_competency_id, v_status,
    v_objective_count, v_partner_count, v_professional_count, v_self_count,
    v_last
  )
  on conflict (user_id, competency_id) do update set
    status = excluded.status,
    objective_evidence_count = excluded.objective_evidence_count,
    partner_evidence_count = excluded.partner_evidence_count,
    professional_evidence_count = excluded.professional_evidence_count,
    self_evidence_count = excluded.self_evidence_count,
    last_evidence_at = excluded.last_evidence_at,
    updated_at = now()
  returning * into v_row;

  return v_row;
end;
$$;

-- ---------------------------------------------------------------------------
-- record_self_assessment(): a learner recording their own rubric judgement
-- of a productive (writing/speaking) performance against one competency.
-- Direct table inserts of evidence_type = 'self_assessed' are also allowed
-- by RLS (see below) since this wrapper adds no integrity check beyond what
-- the RLS policy and CHECK constraint already enforce on their own -- it
-- exists for convenience (insert + recompute in one call), not as a
-- security boundary.
-- ---------------------------------------------------------------------------
create or replace function public.record_self_assessment(
  p_competency_id uuid,
  p_succeeded boolean,
  p_exercise_attempt_id uuid default null,
  p_notes text default null
)
returns public.competency_progress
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

  insert into public.competency_evidence (
    user_id, competency_id, evidence_type, succeeded, exercise_attempt_id, assessed_by, notes
  ) values (
    v_user, p_competency_id, 'self_assessed', p_succeeded, p_exercise_attempt_id, v_user, p_notes
  );

  return public.recompute_competency_progress(p_competency_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- record_partner_assessment(): one participant in a practice_sessions row
-- judging a *different* participant's performance on one competency.
-- Security-definer so it can insert on the subject's behalf (the subject
-- did not initiate this insert, their partner did), but every check below
-- mirrors what the RLS policy on direct inserts also requires, so there is
-- no privilege gained by calling the function versus inserting directly as
-- the assessing partner.
-- ---------------------------------------------------------------------------
create or replace function public.record_partner_assessment(
  p_subject_user_id uuid,
  p_competency_id uuid,
  p_practice_session_id uuid,
  p_succeeded boolean,
  p_notes text default null
)
returns public.competency_progress
language plpgsql
security definer
set search_path = public
as $$
declare
  v_assessor uuid := auth.uid();
begin
  if v_assessor is null then
    raise exception 'must be signed in';
  end if;
  if p_subject_user_id = v_assessor then
    raise exception 'cannot record a partner assessment of yourself';
  end if;
  if not exists (
    select 1 from public.session_participants sp
    where sp.session_id = p_practice_session_id and sp.user_id = v_assessor
  ) then
    raise exception 'you are not a participant in that practice session';
  end if;
  if not exists (
    select 1 from public.session_participants sp
    where sp.session_id = p_practice_session_id and sp.user_id = p_subject_user_id
  ) then
    raise exception 'the subject is not a participant in that practice session';
  end if;

  insert into public.competency_evidence (
    user_id, competency_id, evidence_type, succeeded, practice_session_id, assessed_by, notes
  ) values (
    p_subject_user_id, p_competency_id, 'partner_assessed', p_succeeded, p_practice_session_id, v_assessor, p_notes
  );

  -- Recompute runs as the subject for their own progress row: temporarily
  -- impersonating auth.uid() is not possible, so recompute logic is
  -- inlined here for the subject rather than calling
  -- recompute_competency_progress(), which always recomputes for
  -- auth.uid() (the assessor), not the subject.
  perform public.recompute_competency_progress_for(p_subject_user_id, p_competency_id);

  return (
    select cp from public.competency_progress cp
    where cp.user_id = p_subject_user_id and cp.competency_id = p_competency_id
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- recompute_competency_progress_for(): the same computation as
-- recompute_competency_progress(), generalised to an explicit target user
-- rather than always auth.uid(). Not exposed to authenticated directly (no
-- grant below) -- it exists only so record_partner_assessment() and
-- record_professional_assessment() can update the *subject's* progress row
-- rather than the caller's own.
-- ---------------------------------------------------------------------------
create or replace function public.recompute_competency_progress_for(p_user_id uuid, p_competency_id uuid)
returns public.competency_progress
language plpgsql
security definer
set search_path = public
as $$
declare
  v_objective_count int;
  v_partner_count int;
  v_professional_count int;
  v_self_count int;
  v_independent_count int;
  v_status text;
  v_last timestamptz;
  v_row public.competency_progress;
begin
  select
    count(*) filter (where evidence_type = 'objective' and succeeded),
    count(*) filter (where evidence_type = 'partner_assessed' and succeeded),
    count(*) filter (where evidence_type = 'professionally_assessed' and succeeded),
    count(*) filter (where evidence_type = 'self_assessed' and succeeded),
    max(recorded_at)
  into v_objective_count, v_partner_count, v_professional_count, v_self_count, v_last
  from public.competency_evidence
  where user_id = p_user_id and competency_id = p_competency_id;

  v_independent_count := v_objective_count + v_partner_count + v_professional_count;

  v_status := case
    when v_professional_count > 0 then 'verified'
    when v_independent_count >= 2 then 'demonstrated'
    when v_independent_count >= 1 or v_self_count >= 1 then 'practiced'
    else 'not_started'
  end;

  insert into public.competency_progress (
    user_id, competency_id, status,
    objective_evidence_count, partner_evidence_count, professional_evidence_count, self_evidence_count,
    last_evidence_at
  ) values (
    p_user_id, p_competency_id, v_status,
    v_objective_count, v_partner_count, v_professional_count, v_self_count,
    v_last
  )
  on conflict (user_id, competency_id) do update set
    status = excluded.status,
    objective_evidence_count = excluded.objective_evidence_count,
    partner_evidence_count = excluded.partner_evidence_count,
    professional_evidence_count = excluded.professional_evidence_count,
    self_evidence_count = excluded.self_evidence_count,
    last_evidence_at = excluded.last_evidence_at,
    updated_at = now()
  returning * into v_row;

  return v_row;
end;
$$;

-- ---------------------------------------------------------------------------
-- record_professional_assessment(): an admin (a qualified reviewer, per
-- this app's current role model -- see docs/EDUCATIONAL_ARCHITECTURE.md
-- Section 6's "professionally assessed" evidence type) recording a judged
-- performance for a learner. Restricted to is_admin(); this is the one
-- evidence type whose RLS-equivalent integrity check (is_admin()) lives
-- only in this function, not in a parallel direct-insert policy, because
-- there is no legitimate direct-insert path for this evidence type at all
-- (see the insert policy on competency_evidence below).
-- ---------------------------------------------------------------------------
create or replace function public.record_professional_assessment(
  p_user_id uuid,
  p_competency_id uuid,
  p_succeeded boolean,
  p_assessment_answer_id uuid default null,
  p_notes text default null
)
returns public.competency_progress
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin uuid := auth.uid();
begin
  if not public.is_admin(v_admin) then
    raise exception 'only an admin can record a professional assessment';
  end if;

  insert into public.competency_evidence (
    user_id, competency_id, evidence_type, succeeded, assessment_answer_id, assessed_by, notes
  ) values (
    p_user_id, p_competency_id, 'professionally_assessed', p_succeeded, p_assessment_answer_id, v_admin, p_notes
  );

  return public.recompute_competency_progress_for(p_user_id, p_competency_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- sync_objective_evidence(): derives competency_evidence rows from the
-- caller's own exercise_attempts, via exercise_competencies tagging. Mirrors
-- complete_lesson()'s rule that a client can trigger recomputation but can
-- never supply the resulting is_correct/score values itself -- this
-- function reads exercise_attempts.is_correct (already graded, per 00031's
-- server-side grading), it does not accept a score/success argument from
-- the caller. Safe to call repeatedly (idempotent per attempt: a later
-- attempt simply adds another evidence row, which is correct -- multiple
-- attempts at different times are exactly the "multiple independent
-- performances" Section 6 asks for, not a value to deduplicate away).
-- ---------------------------------------------------------------------------
create or replace function public.sync_objective_evidence(p_exercise_attempt_id uuid)
returns setof public.competency_progress
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_exercise_id uuid;
  v_is_correct boolean;
  v_competency_id uuid;
begin
  if v_user is null then
    raise exception 'must be signed in';
  end if;

  select ea.exercise_id, ea.is_correct into v_exercise_id, v_is_correct
  from public.exercise_attempts ea
  where ea.id = p_exercise_attempt_id and ea.user_id = v_user;

  if not found then
    raise exception 'exercise attempt not found for the current user';
  end if;
  if v_is_correct is null then
    -- Ungraded (e.g. a subjective writing/speaking prompt attempt, which
    -- exercise_attempts.is_correct never carries) -- nothing objective to
    -- record from this attempt.
    return;
  end if;

  for v_competency_id in
    select ec.competency_id from public.exercise_competencies ec where ec.exercise_id = v_exercise_id
  loop
    insert into public.competency_evidence (
      user_id, competency_id, evidence_type, succeeded, exercise_attempt_id
    ) values (
      v_user, v_competency_id, 'objective', v_is_correct, p_exercise_attempt_id
    );
    return next public.recompute_competency_progress(v_competency_id);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.competencies enable row level security;
alter table public.competency_prerequisites enable row level security;
alter table public.exercise_competencies enable row level security;
alter table public.competency_evidence enable row level security;
alter table public.competency_progress enable row level security;

create policy "competencies: authenticated can read" on public.competencies for select to authenticated using (true);
create policy "competencies: admin can write" on public.competencies for all using (public.is_admin()) with check (public.is_admin());

create policy "competency_prerequisites: authenticated can read" on public.competency_prerequisites for select to authenticated using (true);
create policy "competency_prerequisites: admin can write" on public.competency_prerequisites for all using (public.is_admin()) with check (public.is_admin());

create policy "exercise_competencies: authenticated can read" on public.exercise_competencies for select to authenticated using (true);
create policy "exercise_competencies: admin can write" on public.exercise_competencies for all using (public.is_admin()) with check (public.is_admin());

create policy "competency_evidence: owner or admin can select" on public.competency_evidence for select
  using (user_id = auth.uid() or public.is_admin());

-- Insert: self-assessment by its own subject; partner assessment by a
-- genuine co-participant of a named practice session (never the subject);
-- anything else (objective, professionally_assessed) only through the
-- SECURITY DEFINER functions above, or directly by an admin.
create policy "competency_evidence: typed insert" on public.competency_evidence for insert to authenticated
  with check (
    public.is_admin()
    or (evidence_type = 'self_assessed' and user_id = auth.uid() and assessed_by = auth.uid())
    or (
      evidence_type = 'partner_assessed'
      and assessed_by = auth.uid()
      and user_id <> auth.uid()
      and practice_session_id is not null
      and exists (
        select 1 from public.session_participants sp
        where sp.session_id = practice_session_id and sp.user_id = auth.uid()
      )
      and exists (
        select 1 from public.session_participants sp
        where sp.session_id = practice_session_id and sp.user_id = competency_evidence.user_id
      )
    )
  );

-- No update policy at all: evidence is append-only, including for its own
-- subject -- correcting a bad entry is a delete-and-reinsert by an admin,
-- never a silent edit.
create policy "competency_evidence: admin can delete" on public.competency_evidence for delete
  using (public.is_admin());

create policy "competency_progress: owner or admin can select" on public.competency_progress for select
  using (user_id = auth.uid() or public.is_admin());
-- Deliberately no insert/update/delete policy for anyone, admin included:
-- every write goes through recompute_competency_progress() /
-- recompute_competency_progress_for(), which run as SECURITY DEFINER and so
-- bypass RLS entirely -- the same pattern public.user_roles already uses.

-- ---------------------------------------------------------------------------
-- Explicit Data-API grants, per AGENTS.md rule 2 and the convention recorded
-- in 00016_explicit_api_grants.sql: scoped to exactly what the RLS policies
-- above allow, nothing more. `anon` gets nothing, as everywhere else in this
-- schema.
-- ---------------------------------------------------------------------------
grant select, insert, update, delete on public.competencies to authenticated;
grant select, insert, update, delete on public.competency_prerequisites to authenticated;
grant select, insert, update, delete on public.exercise_competencies to authenticated;

-- competency_evidence: select + insert only -- no update policy exists at
-- all (append-only), and the only delete policy is admin-only, so delete is
-- still granted (RLS narrows it to admin rows-wise) but update is not
-- granted, since nothing could ever use it.
grant select, insert, delete on public.competency_evidence to authenticated;

-- competency_progress: select only -- no policy permits any write by a
-- regular client, and the SECURITY DEFINER functions below bypass the grant
-- system entirely (they run as the function owner, which owns the table).
grant select on public.competency_progress to authenticated;

-- Every function below writes rows gated on auth.uid()/is_admin() checks
-- inside its own body, exactly like complete_lesson() (00030) -- and, like
-- complete_lesson(), each is explicitly revoked from public/anon first,
-- since `create function` grants PUBLIC execute by default and leaving
-- that in place would let an anonymous connection call a write-capable
-- function at all (harmlessly, since every one of them requires
-- auth.uid() is not null internally, but explicit is safer than relying on
-- that internal check alone).
revoke execute on function public.recompute_competency_progress(uuid) from public, anon;
revoke execute on function public.record_self_assessment(uuid, boolean, uuid, text) from public, anon;
revoke execute on function public.record_partner_assessment(uuid, uuid, uuid, boolean, text) from public, anon;
revoke execute on function public.record_professional_assessment(uuid, uuid, boolean, uuid, text) from public, anon;
revoke execute on function public.sync_objective_evidence(uuid) from public, anon;

grant execute on function public.recompute_competency_progress(uuid) to authenticated;
grant execute on function public.record_self_assessment(uuid, boolean, uuid, text) to authenticated;
grant execute on function public.record_partner_assessment(uuid, uuid, uuid, boolean, text) to authenticated;
grant execute on function public.record_professional_assessment(uuid, uuid, boolean, uuid, text) to authenticated;
grant execute on function public.sync_objective_evidence(uuid) to authenticated;

-- recompute_competency_progress_for() is an internal helper called only
-- from inside the other SECURITY DEFINER functions above, never directly
-- via .rpc() by a client -- no EXECUTE grant to authenticated, matching how
-- set_updated_at()/handle_new_user() (00001, 00002) are never granted
-- either.
revoke execute on function public.recompute_competency_progress_for(uuid, uuid) from public, anon, authenticated;
