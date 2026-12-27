-- Server-authoritative assessment scores (stabilization audit, 26 Dec 2026).
--
-- Problem: "assessment_attempts: owner rw" and "assessment_answers: owner rw"
-- (00007) let a learner's browser write any answer score, any attempt
-- total_score/max_score and status = 'graded', and keep rewriting answers after
-- submission. The scores shown on the results and Progress pages were therefore
-- whatever the browser sent. Lesson attempts had the same problem and were fixed
-- by a recomputing trigger in 00031; this applies the same pattern here.
--
-- After this migration, for requests made through the Data API (roles
-- authenticated/anon):
--   * an auto-graded answer's score is recomputed from the question's stored
--     answer key; the client's score is ignored, graded_by is forced to 'auto';
--   * a self-assessed answer keeps the learner's own rating, clamped to
--     [0, max_score] and labelled graded_by = 'self' (never 'auto'/'manual');
--   * an answer must belong to a question of the attempt's own assessment;
--   * answers cannot be added or changed once the attempt is submitted;
--   * a new attempt always starts as in_progress with no scores;
--   * submitting computes total_score, max_score and the new auto_score /
--     auto_max_score server-side; a submitted attempt is immutable, and
--     submitting it again is a harmless no-op (replay-safe).
-- Admins (is_admin()) keep the manual-review path: they may record
-- graded_by = 'manual' scores and edit attempts.
--
-- Not changed: assessment scores still do not create competency evidence
-- (only record_professional_assessment() does, 00035), and the answer key
-- remains readable by learners (see docs/RELEASE_READINESS_2026-12-26.md for
-- the proposed follow-up). Historical attempts are not rewritten: their
-- auto_score stays null, which the UI shows as "recorded before server checks".
--
-- Backward compatible: the old client still sends scores and totals; they are
-- simply overwritten. Either release order (database first or frontend first)
-- keeps working; database first is recommended.

alter table public.assessment_attempts
  add column if not exists auto_score numeric(6,2),
  add column if not exists auto_max_score numeric(6,2);
comment on column public.assessment_attempts.auto_score is
  'Server-computed points from automatically graded questions only. Null for attempts submitted before 00051.';
comment on column public.assessment_attempts.auto_max_score is
  'Server-computed maximum for automatically graded questions only. Null for attempts submitted before 00051.';

create or replace function public.grade_assessment_answer()
returns trigger language plpgsql security invoker set search_path = pg_catalog, public
as $$
declare
  v_attempt public.assessment_attempts%rowtype;
  v_question public.assessment_questions%rowtype;
  v_value text;
  v_correct boolean;
begin
  -- Only Data API roles are constrained; migrations, operators and service_role are trusted.
  -- SECURITY INVOKER, so current_user is the caller's role and reads obey the caller's RLS.
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  select * into v_attempt from public.assessment_attempts where id = new.attempt_id;
  select * into v_question from public.assessment_questions where id = new.question_id;
  if v_attempt.id is null or v_question.id is null then
    raise exception 'assessment answer refers to an unknown attempt or question';
  end if;
  if v_question.assessment_id <> v_attempt.assessment_id then
    raise exception 'question does not belong to this attempt''s assessment';
  end if;
  if tg_op = 'UPDATE' and (new.attempt_id <> old.attempt_id or new.question_id <> old.question_id) then
    raise exception 'an answer cannot be moved to another attempt or question';
  end if;

  if public.is_admin() and new.graded_by = 'manual' then
    new.score := greatest(0, least(coalesce(new.score, 0), v_question.max_score));
    return new;
  end if;

  if v_attempt.status <> 'in_progress' then
    raise exception 'this attempt has already been submitted; start a retake to answer again'
      using errcode = 'P0001';
  end if;

  if v_question.grading_mode = 'auto' then
    new.graded_by := 'auto';
    new.feedback := null;
    v_value := coalesce(new.response->>'value', new.response->>'index', new.response->>'text', '');
    if v_question.content ? 'options' then
      v_correct := v_value ~ '^\s*-?\d+\s*$'
        and v_value::int = (v_question.correct_answer->>'index')::int;
    else
      v_correct := lower(trim(regexp_replace(v_value, '\s+', ' ', 'g'))) in (
        select lower(trim(regexp_replace(a, '\s+', ' ', 'g')))
        from jsonb_array_elements_text(coalesce(v_question.correct_answer->'accepted', '[]'::jsonb)) a);
    end if;
    new.score := case when coalesce(v_correct, false) then v_question.max_score else 0 end;
  else
    -- Self-rating: the learner's own judgement, never presented as verified.
    new.graded_by := 'self';
    new.feedback := null;
    if new.score is not null then
      new.score := greatest(0, least(round(new.score), v_question.max_score));
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.finalize_assessment_attempt()
returns trigger language plpgsql security invoker set search_path = pg_catalog, public
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if public.is_admin() and tg_op = 'UPDATE' then
    return new; -- manual review path
  end if;

  if tg_op = 'INSERT' then
    new.status := 'in_progress';
    new.submitted_at := null;
    new.total_score := null; new.max_score := null;
    new.auto_score := null; new.auto_max_score := null;
    new.started_at := now();
    return new;
  end if;

  -- UPDATE by the learner.
  if old.status <> 'in_progress' then
    return old; -- submitted attempts are immutable; re-submitting is a no-op
  end if;
  new.id := old.id; new.user_id := old.user_id; new.assessment_id := old.assessment_id;
  new.started_at := old.started_at;

  if new.status in ('submitted', 'graded') then
    new.status := 'graded';
    new.submitted_at := now();
    select coalesce(sum(a.score), 0),
           coalesce(sum(a.score) filter (where q.grading_mode = 'auto'), 0)
      into new.total_score, new.auto_score
    from public.assessment_answers a
    join public.assessment_questions q on q.id = a.question_id
    where a.attempt_id = old.id and q.assessment_id = old.assessment_id;
    select coalesce(sum(q.max_score), 0),
           coalesce(sum(q.max_score) filter (where q.grading_mode = 'auto'), 0)
      into new.max_score, new.auto_max_score
    from public.assessment_questions q where q.assessment_id = old.assessment_id;
  else
    new.status := 'in_progress';
    new.submitted_at := null;
    new.total_score := null; new.max_score := null;
    new.auto_score := null; new.auto_max_score := null;
  end if;
  return new;
end;
$$;

-- Trigger-only functions: no role calls them directly (00018/00031 convention).
revoke all on function public.grade_assessment_answer() from public, anon, authenticated, service_role;
revoke all on function public.finalize_assessment_attempt() from public, anon, authenticated, service_role;

drop trigger if exists trg_grade_assessment_answer on public.assessment_answers;
create trigger trg_grade_assessment_answer
  before insert or update on public.assessment_answers
  for each row execute function public.grade_assessment_answer();

drop trigger if exists trg_finalize_assessment_attempt on public.assessment_attempts;
create trigger trg_finalize_assessment_attempt
  before insert or update on public.assessment_attempts
  for each row execute function public.finalize_assessment_attempt();
