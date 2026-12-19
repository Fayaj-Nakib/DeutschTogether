-- Mastery system: lesson completion must be computed from the learner's
-- own recorded exercise_attempts, never trusted as an arbitrary
-- client-supplied status/score. Previously `lesson_progress: owner rw`
-- (00004_progress.sql) let any authenticated client upsert
-- status = 'completed' with any score it liked, for any lesson it had
-- enrolled in -- nothing recomputed that from the learner's actual
-- answers. complete_lesson() is now the only path that may set
-- status = 'completed'; a trigger blocks every other write from doing so
-- (see block_direct_lesson_completion below). Direct client writes still
-- work for status = 'in_progress' (used on opening a lesson) and for
-- reading/upserting any other column -- only the 'completed' transition
-- is restricted.
--
-- "Mastery" vs. "guided practice": guided_practice-stage exercises are
-- for learning, not graded into the threshold. The 80% objective-mastery
-- threshold (configurable per lesson, for future curriculum needs) is
-- computed only from auto-graded exercises (multiple_choice, fill_blank,
-- sentence_order, reading/listening_comprehension) in guided_practice,
-- independent_practice, or assessment stage -- never from explanation
-- (teach/demonstrate, nothing to grade) or writing/speaking prompts
-- (subjective self/partner assessment, excluded from the objective %
-- per the brief, tracked instead as "required activity completed").

alter table public.lessons
  add column if not exists mastery_threshold numeric(4, 3) not null default 0.800
  check (mastery_threshold > 0 and mastery_threshold <= 1);

alter table public.lesson_progress
  add column if not exists objective_score numeric(5, 2),
  add column if not exists required_total int not null default 0,
  add column if not exists required_completed int not null default 0,
  add column if not exists is_mastered boolean not null default false;

-- ---------------------------------------------------------------------
-- Block any write that sets status = 'completed' unless complete_lesson()
-- itself flagged the current transaction as trusted. A regular client
-- upsert (e.g. the existing "mark in_progress on open" write) never sets
-- this, so it can never reach 'completed' directly.
-- ---------------------------------------------------------------------
create or replace function public.block_direct_lesson_completion()
returns trigger
language plpgsql
as $$
begin
  if new.status = 'completed' and coalesce(current_setting('app.trusted_lesson_completion', true), '') <> 'true' then
    raise exception 'lesson completion must be recorded via complete_lesson(), not written directly';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_block_direct_lesson_completion on public.lesson_progress;
create trigger trg_block_direct_lesson_completion
  before insert or update on public.lesson_progress
  for each row execute function public.block_direct_lesson_completion();

-- ---------------------------------------------------------------------
-- complete_lesson(): recomputes required-activity completion and the
-- objective mastery score from exercise_attempts for the *calling* user
-- (auth.uid() -- never a client-supplied user id) and this lesson, then
-- records the result. Each exercise's most recent attempt is the one
-- that counts, so unlimited retries (brief section 5) naturally update
-- the score without needing to delete history -- every attempt still
-- persists in exercise_attempts.
-- ---------------------------------------------------------------------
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
    score = excluded.score,
    objective_score = excluded.objective_score,
    required_total = excluded.required_total,
    required_completed = excluded.required_completed,
    is_mastered = excluded.is_mastered,
    completed_at = coalesce(public.lesson_progress.completed_at, excluded.completed_at),
    updated_at = now()
  returning * into v_row;

  return v_row;
end;
$$;

revoke execute on function public.complete_lesson(uuid) from public, anon;
grant execute on function public.complete_lesson(uuid) to authenticated;
