-- Bug found while wiring the real /learn page into the competency
-- framework (tests/integration/competency-evidence-wiring.test.js): a
-- competency with only a *failed* piece of evidence (e.g. a self-assessed
-- rubric where the learner honestly marked most criteria unmet, or a wrong
-- objective attempt whose exercise happens to be tagged) stayed at
-- 'not_started' forever, because recompute_competency_progress() only
-- counted evidence rows where `succeeded` was true, for every evidence
-- type including self_assessed. That contradicts this migration's own
-- documentation in 00035 ("'practiced': some evidence exists..."): a
-- learner who has genuinely attempted and been assessed on a competency,
-- even unsuccessfully, has *practiced* it -- 'practiced' was always meant
-- to mean "there is some record of engagement", not "there is at least
-- one successful record". The 'demonstrated'/'verified' tiers are
-- unaffected by this fix and still require successful, independent
-- (non-self) evidence exactly as before -- this only changes what counts
-- as having left 'not_started' at all.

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
    max(recorded_at)
  into v_objective_count, v_partner_count, v_professional_count, v_self_count, v_total_count, v_last
  from public.competency_evidence
  where user_id = v_user and competency_id = p_competency_id;

  v_independent_count := v_objective_count + v_partner_count + v_professional_count;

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
    max(recorded_at)
  into v_objective_count, v_partner_count, v_professional_count, v_self_count, v_total_count, v_last
  from public.competency_evidence
  where user_id = p_user_id and competency_id = p_competency_id;

  v_independent_count := v_objective_count + v_partner_count + v_professional_count;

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

-- Ownership/grants are unaffected (`create or replace function` keeps the
-- existing signature, owner, and ACL); no grant statements are needed in
-- this migration.
