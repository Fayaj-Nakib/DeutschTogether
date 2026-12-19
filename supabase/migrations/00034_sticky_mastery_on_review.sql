-- Comprehensive-overhaul brief follow-up: "verify that previously earned
-- mastery is preserved during subsequent unsuccessful reviews."
--
-- It wasn't. complete_lesson() (00030) recomputes objective_score from
-- each exercise's *latest* attempt every time it's called, and its
-- `on conflict ... do update set is_mastered = excluded.is_mastered`
-- overwrote the stored value unconditionally. A learner who already
-- mastered a lesson, then later reopened it to review and scored worse
-- on a retry of even one exercise, would have is_mastered flipped back
-- to false -- directly contradicting section 16's "do not punish
-- learners for revisiting lessons or taking breaks," and silently
-- demoting a genuine, already-recorded achievement.
--
-- (required_total/required_completed are not at risk of the same
-- regression: required_completed counts every exercise this user has
-- *ever* attempted at least once, not just this round's, so it can only
-- stay the same or grow -- status therefore can't revert from
-- 'completed' to 'in_progress' on a review either. The actual exposure
-- was is_mastered and, as a consequence, the displayed score.)
--
-- Fix: once is_mastered is true for a (user, lesson), it stays true --
-- a later recompute can only add to it (OR), never remove it. score and
-- objective_score are floored at their previous value once mastered too,
-- so the UI never shows a "Mastered" badge next to a score that implies
-- otherwise. Before mastery is first reached, nothing changes: scores
-- still update fully with every retry, exactly as the existing
-- 79%->80%->100% progression test already covers.
create or replace function public.complete_lesson(p_lesson_id uuid)
returns public.lesson_progress
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_threshold numeric;
  v_required_total int;
  v_required_completed int;
  v_objective_total numeric;
  v_objective_earned numeric;
  v_is_mastered boolean;
  v_status text;
  v_row public.lesson_progress;
begin
  if v_user is null then
    raise exception 'must be signed in';
  end if;

  select mastery_threshold into v_threshold from public.lessons where id = p_lesson_id;
  if not found then
    raise exception 'lesson not found';
  end if;

  select count(*) into v_required_total
  from public.exercises e
  where e.lesson_id = p_lesson_id and e.status = 'published' and e.type <> 'explanation';

  select count(distinct ea.exercise_id) into v_required_completed
  from public.exercise_attempts ea
  join public.exercises e on e.id = ea.exercise_id
  where ea.user_id = v_user
    and e.lesson_id = p_lesson_id
    and e.status = 'published'
    and e.type <> 'explanation';

  with latest as (
    select distinct on (ea.exercise_id) ea.exercise_id, ea.score, e.points
    from public.exercise_attempts ea
    join public.exercises e on e.id = ea.exercise_id
    where ea.user_id = v_user
      and e.lesson_id = p_lesson_id
      and e.status = 'published'
      and e.type not in ('explanation', 'writing_prompt', 'speaking_prompt', 'flashcard_set')
    order by ea.exercise_id, ea.attempted_at desc
  )
  select coalesce(sum(points), 0), coalesce(sum(least(coalesce(score, 0), points)), 0)
    into v_objective_total, v_objective_earned
  from latest;

  v_status := case when v_required_total > 0 and v_required_completed >= v_required_total then 'completed' else 'in_progress' end;
  v_is_mastered := v_status = 'completed' and (v_objective_total = 0 or (v_objective_earned / v_objective_total) >= v_threshold);

  perform set_config('app.trusted_lesson_completion', 'true', true);

  insert into public.lesson_progress (
    user_id, lesson_id, status, score, objective_score, required_total, required_completed,
    is_mastered, started_at, completed_at
  )
  values (
    v_user, p_lesson_id, v_status,
    case when v_objective_total > 0 then round((v_objective_earned / v_objective_total) * 100, 2) else null end,
    case when v_objective_total > 0 then round((v_objective_earned / v_objective_total) * 100, 2) else null end,
    v_required_total, v_required_completed, v_is_mastered,
    now(),
    case when v_status = 'completed' then now() else null end
  )
  on conflict (user_id, lesson_id) do update set
    status = excluded.status,
    score = case
      when public.lesson_progress.is_mastered then greatest(coalesce(excluded.score, 0), coalesce(public.lesson_progress.score, 0))
      else excluded.score
    end,
    objective_score = case
      when public.lesson_progress.is_mastered then greatest(coalesce(excluded.objective_score, 0), coalesce(public.lesson_progress.objective_score, 0))
      else excluded.objective_score
    end,
    required_total = excluded.required_total,
    required_completed = excluded.required_completed,
    is_mastered = excluded.is_mastered or public.lesson_progress.is_mastered,
    completed_at = coalesce(public.lesson_progress.completed_at, excluded.completed_at),
    updated_at = now()
  returning * into v_row;

  return v_row;
end;
$$;

-- No grant change needed: same function signature/owner as 00030, which
-- already has `grant execute ... to authenticated`.
