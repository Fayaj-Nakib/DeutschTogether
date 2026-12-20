-- Fix (explicit instruction): "independent evidence" must mean genuinely
-- different, meaningful demonstrations, not repeated submissions of the
-- identical exercise. Before this migration, 'demonstrated' only required
-- two successful objective evidence *rows* -- and sync_objective_evidence
-- logs one row per attempt, so retrying the exact same multiple_choice
-- question twice (e.g. opening a lesson, getting it right, then
-- "practicing" it again) counted as two independent pieces of evidence for
-- the same competency. That is not what Section 6 of
-- docs/EDUCATIONAL_ARCHITECTURE.md means by "more than one varied
-- performance".
--
-- Fix: competency_evidence gains a denormalised `exercise_id` (populated
-- for 'objective' evidence from the attempt's own exercise), and the
-- recompute functions now require independence by *distinct source*, not
-- just distinct row:
--   - objective: distinct exercise_id among successful rows (two attempts
--     at the SAME exercise count once, not twice; two attempts at two
--     DIFFERENT tagged exercises count as two).
--   - partner_assessed: distinct practice_session_id among successful
--     rows (the same practical proxy for "a different occasion", since a
--     single session is one scheduled practice occasion).
--   - professionally_assessed: already sufficient at a single success for
--     'verified' (no "two or more" threshold applies to it), so no
--     deduplication is needed there.
-- The stored *_evidence_count columns remain plain totals (how many times
-- evidence was recorded at all, successful or not, consistent with
-- 00037) -- only the status computation itself now requires distinctness.

alter table public.competency_evidence
  add column if not exists exercise_id uuid references public.exercises (id) on delete cascade;

update public.competency_evidence ce
set exercise_id = ea.exercise_id
from public.exercise_attempts ea
where ce.exercise_attempt_id = ea.id and ce.exercise_id is null;

create index if not exists idx_competency_evidence_exercise on public.competency_evidence (exercise_id);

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
  v_total_count int;
  v_objective_independent int;
  v_partner_independent int;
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
    count(*) filter (where evidence_type = 'self_assessed'),
    count(*),
    count(distinct exercise_id) filter (where evidence_type = 'objective' and succeeded),
    count(distinct practice_session_id) filter (where evidence_type = 'partner_assessed' and succeeded),
    max(recorded_at)
  into v_objective_count, v_partner_count, v_professional_count, v_self_count, v_total_count,
       v_objective_independent, v_partner_independent, v_last
  from public.competency_evidence
  where user_id = v_user and competency_id = p_competency_id;

  v_independent_count := v_objective_independent + v_partner_independent + v_professional_count;

  v_status := case
    when v_professional_count > 0 then 'verified'
    when v_independent_count >= 2 then 'demonstrated'
    when v_total_count >= 1 then 'practiced'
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
  v_total_count int;
  v_objective_independent int;
  v_partner_independent int;
  v_independent_count int;
  v_status text;
  v_last timestamptz;
  v_row public.competency_progress;
begin
  select
    count(*) filter (where evidence_type = 'objective' and succeeded),
    count(*) filter (where evidence_type = 'partner_assessed' and succeeded),
    count(*) filter (where evidence_type = 'professionally_assessed' and succeeded),
    count(*) filter (where evidence_type = 'self_assessed'),
    count(*),
    count(distinct exercise_id) filter (where evidence_type = 'objective' and succeeded),
    count(distinct practice_session_id) filter (where evidence_type = 'partner_assessed' and succeeded),
    max(recorded_at)
  into v_objective_count, v_partner_count, v_professional_count, v_self_count, v_total_count,
       v_objective_independent, v_partner_independent, v_last
  from public.competency_evidence
  where user_id = p_user_id and competency_id = p_competency_id;

  v_independent_count := v_objective_independent + v_partner_independent + v_professional_count;

  v_status := case
    when v_professional_count > 0 then 'verified'
    when v_independent_count >= 2 then 'demonstrated'
    when v_total_count >= 1 then 'practiced'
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
    return;
  end if;

  for v_competency_id in
    select ec.competency_id from public.exercise_competencies ec where ec.exercise_id = v_exercise_id
  loop
    insert into public.competency_evidence (
      user_id, competency_id, evidence_type, succeeded, exercise_attempt_id, exercise_id
    ) values (
      v_user, v_competency_id, 'objective', v_is_correct, p_exercise_attempt_id, v_exercise_id
    );
    return next public.recompute_competency_progress(v_competency_id);
  end loop;
end;
$$;

-- No RLS/grant change: the new column is covered by the same policies and
-- grants as the rest of the table (00035); function signatures/owners are
-- unchanged by `create or replace function`.
