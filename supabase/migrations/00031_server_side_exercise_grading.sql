-- Security fix (comprehensive-overhaul brief, section 14): the mastery
-- system added in 00030 correctly recomputes a lesson's aggregate from
-- exercise_attempts server-side, but the attempt rows it aggregates were
-- themselves never validated -- exercise_attempts: owner rw
-- (00004_progress.sql) lets any authenticated client insert OR update its
-- own attempt rows with any is_correct/score it likes, for any exercise.
-- A learner (or a modified client) could submit a wrong answer with
-- score: 100, is_correct: true and complete_lesson() would trust it
-- completely, directly inflating objective_score and is_mastered.
--
-- Fix: a BEFORE INSERT OR UPDATE trigger that recomputes is_correct/score
-- itself, from the exercise's own stored correct_answer/content, for
-- every auto-gradable type -- overwriting whatever the client sent for
-- those two columns, the same way src/lib/grading.js's gradeExercise()
-- computes them client-side (kept in sync deliberately; see
-- tests/unit/grading.test.js and tests/integration/lesson-mastery.test.js
-- for both sides being exercised). The client-side copy still runs too,
-- for instant feedback without waiting on a round trip -- this trigger is
-- what makes the *stored*, mastery-affecting value trustworthy regardless
-- of what the client claims.
--
-- Subjective types (writing_prompt/speaking_prompt) keep their
-- self/partner-reported score (there is no objective answer key to check
-- it against -- see docs/CURRICULUM.md), but graded_by is normalized so a
-- client cannot mislabel a self-assessment as 'auto', and the score is
-- clamped into [0, points] as a sanity bound. flashcard_set/explanation
-- (pure completion, nothing to grade) always get is_correct = null,
-- score untouched, graded_by forced to 'completion'. None of this changes
-- complete_lesson()'s own logic, which already excludes subjective and
-- completion types from the objective percentage (00030) -- this
-- migration protects the auto-graded types that calculation *does* trust.

create or replace function public.grade_exercise_attempt()
returns trigger
language plpgsql
as $$
declare
  v_type text;
  v_correct jsonb;
  v_content jsonb;
  v_points int;
  v_is_correct boolean;
  v_score numeric;
  v_accepted text[];
  v_questions jsonb;
  v_answers jsonb;
  v_total int;
  v_correct_count int;
  i int;
begin
  select type, correct_answer, content, points
    into v_type, v_correct, v_content, v_points
  from public.exercises
  where id = new.exercise_id;

  if v_type is null then
    raise exception 'exercise % not found', new.exercise_id;
  end if;

  if v_type = 'multiple_choice' then
    new.graded_by := 'auto';
    v_is_correct := (new.response->>'index')::int = (v_correct->>'index')::int;
    new.is_correct := v_is_correct;
    new.score := case when v_is_correct then v_points else 0 end;

  elsif v_type = 'fill_blank' then
    new.graded_by := 'auto';
    select array_agg(lower(trim(regexp_replace(elem, '\s+', ' ', 'g'))))
      into v_accepted
      from jsonb_array_elements_text(coalesce(v_correct->'accepted', '[]'::jsonb)) as elem;
    v_is_correct := lower(trim(regexp_replace(coalesce(new.response->>'text', ''), '\s+', ' ', 'g')))
      = any (coalesce(v_accepted, array[]::text[]));
    new.is_correct := v_is_correct;
    new.score := case when v_is_correct then v_points else 0 end;

  elsif v_type = 'sentence_order' then
    new.graded_by := 'auto';
    v_is_correct := lower(trim(regexp_replace(coalesce(new.response->>'sentence', ''), '\s+', ' ', 'g')))
      = lower(trim(regexp_replace(coalesce(v_correct->>'sentence', ''), '\s+', ' ', 'g')));
    new.is_correct := v_is_correct;
    new.score := case when v_is_correct then v_points else 0 end;

  elsif v_type in ('reading_comprehension', 'listening_comprehension') then
    new.graded_by := 'auto';
    v_questions := coalesce(v_content->'questions', '[]'::jsonb);
    v_answers := coalesce(new.response->'answers', '[]'::jsonb);
    v_total := jsonb_array_length(v_questions);
    v_correct_count := 0;
    for i in 0 .. v_total - 1 loop
      if (v_answers -> i) is not null
         and (v_answers ->> i)::int = ((v_questions -> i)->>'answerIndex')::int then
        v_correct_count := v_correct_count + 1;
      end if;
    end loop;
    new.is_correct := v_total > 0 and v_correct_count = v_total;
    new.score := case when v_total > 0 then round((v_correct_count::numeric / v_total) * v_points) else 0 end;

  elsif v_type in ('writing_prompt', 'speaking_prompt') then
    new.is_correct := null;
    if new.graded_by not in ('self', 'partner') then
      new.graded_by := 'self';
    end if;
    if new.score is not null then
      new.score := greatest(0, least(new.score, v_points));
    end if;

  else
    -- flashcard_set, explanation, and any future non-gradable type.
    new.is_correct := null;
    new.graded_by := 'completion';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_grade_exercise_attempt on public.exercise_attempts;
create trigger trg_grade_exercise_attempt
  before insert or update on public.exercise_attempts
  for each row execute function public.grade_exercise_attempt();

-- No explicit EXECUTE grant: a trigger function is invoked internally by
-- Postgres on the triggering statement, not called directly by a role or
-- from an RLS policy expression, so (per the reasoning already recorded
-- in 00030 for block_direct_lesson_completion) it needs none -- matching
-- this project's existing convention for trigger-only functions
-- (00018_function_execute_hardening.sql).

-- Retroactive correction: recompute every already-stored auto-graded
-- attempt from its own response, so historical rows inserted before this
-- migration (on the already-live production database) are held to the
-- same server-validated standard, not just attempts made from now on.
-- This is an additive correction of derived values, not a destructive
-- operation -- no row is deleted, and response/user_id/exercise_id/
-- attempted_at are untouched. exercise_attempts has no updated_at column
-- to "touch", so this re-assigns is_correct to itself (a no-op value
-- change) purely to make this an UPDATE statement, which the trigger
-- above then intercepts and recomputes for real from each row's own
-- response -- deliberately routing every existing row through the same
-- trigger logic instead of duplicating it again here.
update public.exercise_attempts
set is_correct = is_correct
where exercise_id in (
  select id from public.exercises
  where type in ('multiple_choice', 'fill_blank', 'sentence_order', 'reading_comprehension', 'listening_comprehension')
);

-- The attempt correction above can change which attempts actually earned
-- their points; every existing lesson_progress row is therefore
-- recomputed with exactly the same math complete_lesson() (00030) uses,
-- so a lesson whose only path to looking mastered was a forged/incorrect
-- stored score stops looking mastered, instead of leaving stale,
-- now-provably-wrong cached values in place. required_total/
-- required_completed are driven by attempt *existence*, not score, so
-- they are unaffected by this pass -- only score/objective_score/
-- is_mastered can change here. completed_at is deliberately left
-- untouched (this is a correctness fix to existing rows, not a new
-- completion event), so it is not part of this update at all.
do $$
declare
  r record;
  v_threshold numeric;
  v_required_total int;
  v_required_completed int;
  v_objective_total numeric;
  v_objective_earned numeric;
  v_is_mastered boolean;
  v_status text;
  v_score numeric;
begin
  perform set_config('app.trusted_lesson_completion', 'true', true);

  for r in select distinct user_id, lesson_id from public.lesson_progress loop
    select mastery_threshold into v_threshold from public.lessons where id = r.lesson_id;
    if v_threshold is null then
      continue;
    end if;

    select count(*) into v_required_total
    from public.exercises e
    where e.lesson_id = r.lesson_id and e.status = 'published' and e.type <> 'explanation';

    select count(distinct ea.exercise_id) into v_required_completed
    from public.exercise_attempts ea
    join public.exercises e on e.id = ea.exercise_id
    where ea.user_id = r.user_id
      and e.lesson_id = r.lesson_id
      and e.status = 'published'
      and e.type <> 'explanation';

    with latest as (
      select distinct on (ea.exercise_id) ea.exercise_id, ea.score, e.points
      from public.exercise_attempts ea
      join public.exercises e on e.id = ea.exercise_id
      where ea.user_id = r.user_id
        and e.lesson_id = r.lesson_id
        and e.status = 'published'
        and e.type not in ('explanation', 'writing_prompt', 'speaking_prompt', 'flashcard_set')
      order by ea.exercise_id, ea.attempted_at desc
    )
    select coalesce(sum(points), 0), coalesce(sum(least(coalesce(score, 0), points)), 0)
      into v_objective_total, v_objective_earned
    from latest;

    v_status := case when v_required_total > 0 and v_required_completed >= v_required_total then 'completed' else 'in_progress' end;
    v_is_mastered := v_status = 'completed' and (v_objective_total = 0 or (v_objective_earned / v_objective_total) >= v_threshold);
    v_score := case when v_objective_total > 0 then round((v_objective_earned / v_objective_total) * 100, 2) else null end;

    update public.lesson_progress
    set status = v_status,
        score = v_score,
        objective_score = v_score,
        required_total = v_required_total,
        required_completed = v_required_completed,
        is_mastered = v_is_mastered
    where user_id = r.user_id and lesson_id = r.lesson_id;
  end loop;
end $$;
