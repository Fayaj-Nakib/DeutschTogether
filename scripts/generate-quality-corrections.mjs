// Generates supabase/migrations/00049_a1_quality_corrections.sql from
// scripts/a1-quality-corrections.mjs. Only run this before 00049 has been
// applied anywhere; afterwards, add a new numbered migration instead.
import { writeFileSync } from 'node:fs';
import * as c from './a1-quality-corrections.mjs';

const strip = ({ reason, ref, ...rest }) => rest; // documentation fields never reach SQL
const payload = {
  exercises: c.exercises.map(strip),
  newExercises: c.newExercises.map(strip),
  grammarPatterns: c.grammarPatterns.map(strip),
  vocabulary: c.vocabulary.map(strip),
  lessons: c.lessons,
  assessmentQuestions: c.assessmentQuestions,
  assessments: c.assessments.map(strip),
  newAssessmentQuestions: c.newAssessmentQuestions,
};
const json = JSON.stringify(payload);
if (json.includes('$payload$')) throw new Error('payload delimiter collision');

const sql = `-- Language-accuracy and instructional corrections from the December 2026 audit
-- (docs/INSTRUCTIONAL_QUALITY_AUDIT_2026-12-26.md). Generated from
-- scripts/a1-quality-corrections.mjs by scripts/generate-quality-corrections.mjs.
--
-- Defines an operator-only, repeatable content update. It installs nothing by
-- itself: seed.sql calls it for fresh databases, and the release review script
-- calls it after reconcile_a1_curriculum() and apply_a1_pedagogy_updates().
-- No learner table is read or written. No content row is deleted. Natural
-- keys used by the reconciler (exercise prompt, vocabulary headword, lesson
-- and question positions, grammar codes) are never changed, so a later
-- reconcile cannot create duplicates. A target that cannot be found exactly
-- once, or text that is neither in its old nor its corrected form, aborts the
-- whole transaction (content drift needs review, not a silent skip).
create or replace function public.apply_a1_quality_corrections() returns void
language plpgsql security invoker set search_path = pg_catalog, public as $quality$
declare
  payload constant jsonb := $payload$${json}$payload$::jsonb;
  course uuid; level uuid; matches int; target uuid; sibling uuid; lesson uuid; assessment uuid;
  op jsonb; item jsonb; path text[]; current_text text; key text;
begin
  lock table public.modules, public.lessons, public.exercises, public.vocabulary, public.grammar_patterns,
    public.assessments, public.assessment_questions, public.exercise_competencies in share row exclusive mode;
  select count(*), min(c.id::text)::uuid, min(c.cefr_level_id::text)::uuid into matches, course, level
  from public.courses c join public.cefr_levels l on l.id = c.cefr_level_id join public.languages g on g.id = l.language_id
  where g.code = 'de' and l.code = 'A1';
  if matches <> 1 then raise exception 'Expected exactly one German A1 course, found %', matches; end if;

  -- Exercises: matched by unit, lesson position, type and prompt.
  for op in select value from jsonb_array_elements(payload->'exercises') loop
    select count(*), min(e.id::text)::uuid into matches, target
    from public.exercises e join public.lessons l on l.id = e.lesson_id join public.modules m on m.id = l.module_id
    where m.course_id = course and m.week_number = (op->>'unit')::int and l.sort_order = (op->>'lesson')::int
      and e.type = op->>'type' and e.prompt = op->>'prompt';
    if matches <> 1 then raise exception 'Correction target found % times: unit % lesson % "%"', matches, op->>'unit', op->>'lesson', op->>'prompt'; end if;

    for item in select value from jsonb_array_elements(coalesce(op->'replace', '[]')) loop
      path := string_to_array(item->>0, ',');
      select e.content #>> path into current_text from public.exercises e where e.id = target;
      if current_text is null then raise exception 'Missing content path % for "%"', item->>0, op->>'prompt'; end if;
      continue when strpos(current_text, item->>2) > 0;  -- already corrected
      if strpos(current_text, item->>1) = 0 then
        raise exception 'Content drift at % for "%": neither original nor corrected text found', item->>0, op->>'prompt';
      end if;
      update public.exercises set content = jsonb_set(content, path, to_jsonb(replace(current_text, item->>1, item->>2)))
      where id = target;
    end loop;

    for item in select value from jsonb_array_elements(coalesce(op->'json_set', '[]')) loop
      path := string_to_array(item->>0, ',');
      update public.exercises set content = jsonb_set(content, path, item->1, true)
      where id = target and content #> path is distinct from item->1;
    end loop;

    for key in select value from jsonb_array_elements_text(coalesce(op->'json_remove', '[]')) loop
      update public.exercises set content = content - key where id = target and content ? key;
    end loop;

    if op->'set' is not null then
      update public.exercises e set
        explanation = case when op->'set' ? 'explanation' then op->'set'->>'explanation' else e.explanation end,
        prompt_en = case when op->'set' ? 'prompt_en' then op->'set'->>'prompt_en' else e.prompt_en end,
        stage = case when op->'set' ? 'stage' then op->'set'->>'stage' else e.stage end,
        sort_order = case when op->'set' ? 'sort_order' then (op->'set'->>'sort_order')::int else e.sort_order end,
        correct_answer = case when op->'set' ? 'correct_answer' then op->'set'->'correct_answer' else e.correct_answer end
      where e.id = target and (
        (op->'set' ? 'explanation' and e.explanation is distinct from op->'set'->>'explanation') or
        (op->'set' ? 'prompt_en' and e.prompt_en is distinct from op->'set'->>'prompt_en') or
        (op->'set' ? 'stage' and e.stage is distinct from op->'set'->>'stage') or
        (op->'set' ? 'sort_order' and e.sort_order is distinct from (op->'set'->>'sort_order')::int) or
        (op->'set' ? 'correct_answer' and e.correct_answer is distinct from op->'set'->'correct_answer'));
    end if;
  end loop;

  -- New exercises: inserted once, identified by lesson + type + prompt.
  for op in select value from jsonb_array_elements(payload->'newExercises') loop
    select count(*), min(l.id::text)::uuid into matches, lesson
    from public.lessons l join public.modules m on m.id = l.module_id
    where m.course_id = course and m.week_number = (op->>'unit')::int and l.sort_order = (op->>'lesson')::int;
    if matches <> 1 then raise exception 'Lesson for new exercise found % times', matches; end if;
    select min(id::text)::uuid into target from public.exercises
    where lesson_id = lesson and type = op->>'type' and prompt = op->>'prompt';
    if target is null then
      insert into public.exercises (lesson_id, skill, type, stage, prompt, prompt_en, content, correct_answer, explanation, points, sort_order, status)
      values (lesson, op->>'skill', op->>'type', op->>'stage', op->>'prompt', op->>'prompt_en', op->'content', null,
              op->>'explanation', (op->>'points')::int, (op->>'sort_order')::int, 'published')
      returning id into target;
    end if;
    select min(id::text)::uuid into sibling from public.exercises where lesson_id = lesson and prompt = op->>'competency_from_prompt';
    if sibling is null then raise exception 'Competency sibling missing for new exercise "%"', op->>'prompt'; end if;
    insert into public.exercise_competencies (exercise_id, competency_id, is_primary)
    select target, ec.competency_id, ec.is_primary from public.exercise_competencies ec
    where ec.exercise_id = sibling
      and not exists (select 1 from public.exercise_competencies x where x.exercise_id = target and x.competency_id = ec.competency_id);
  end loop;

  for op in select value from jsonb_array_elements(payload->'grammarPatterns') loop
    update public.grammar_patterns g set
      description = coalesce(op->'set'->>'description', g.description),
      example_de = coalesce(op->'set'->>'example_de', g.example_de),
      example_en = coalesce(op->'set'->>'example_en', g.example_en)
    where g.cefr_level_id = level and g.code = op->>'code'
      and (g.description, g.example_de, g.example_en) is distinct from
          (coalesce(op->'set'->>'description', g.description), coalesce(op->'set'->>'example_de', g.example_de), coalesce(op->'set'->>'example_en', g.example_en));
    if not exists (select 1 from public.grammar_patterns where cefr_level_id = level and code = op->>'code') then
      raise exception 'Grammar pattern % missing', op->>'code';
    end if;
  end loop;

  for op in select value from jsonb_array_elements(payload->'vocabulary') loop
    select count(*), min(v.id::text)::uuid into matches, target
    from public.vocabulary v join public.lessons l on l.id = v.lesson_id join public.modules m on m.id = l.module_id
    where m.course_id = course and not v.is_custom and m.week_number = (op->>'unit')::int
      and l.sort_order = (op->>'lesson')::int and v.german_word = op->>'german_word';
    if matches <> 1 then raise exception 'Vocabulary "%" found % times', op->>'german_word', matches; end if;
    update public.vocabulary v set
      english_meaning = coalesce(op->'set'->>'english_meaning', v.english_meaning),
      example_sentence_de = coalesce(op->'set'->>'example_sentence_de', v.example_sentence_de),
      example_sentence_en = coalesce(op->'set'->>'example_sentence_en', v.example_sentence_en)
    where v.id = target and (v.english_meaning, v.example_sentence_de, v.example_sentence_en) is distinct from
      (coalesce(op->'set'->>'english_meaning', v.english_meaning), coalesce(op->'set'->>'example_sentence_de', v.example_sentence_de),
       coalesce(op->'set'->>'example_sentence_en', v.example_sentence_en));
  end loop;

  for op in select value from jsonb_array_elements(payload->'lessons') loop
    select count(*), min(l.id::text)::uuid into matches, target
    from public.lessons l join public.modules m on m.id = l.module_id
    where m.course_id = course and m.week_number = (op->>'unit')::int and l.sort_order = (op->>'lesson')::int;
    if matches <> 1 then raise exception 'Lesson unit % position % found % times', op->>'unit', op->>'lesson', matches; end if;
    update public.lessons set description = op->>'description' where id = target and description is distinct from op->>'description';
  end loop;

  for op in select value from jsonb_array_elements(payload->'assessments') loop
    update public.assessments a set title = op->>'title', recommended_after_week = (op->>'recommended_after_week')::int
    where a.cefr_level_id = level and a.week_number = (op->>'week')::int
      and (a.title, a.recommended_after_week) is distinct from (op->>'title', (op->>'recommended_after_week')::int);
  end loop;

  for op in select value from jsonb_array_elements(payload->'assessmentQuestions') loop
    select count(*), min(q.id::text)::uuid into matches, target
    from public.assessment_questions q join public.assessments a on a.id = q.assessment_id
    where a.cefr_level_id = level and a.week_number = (op->>'unit')::int and q.sort_order = (op->>'sort')::int;
    if matches <> 1 then raise exception 'Assessment question unit % #% found % times', op->>'unit', op->>'sort', matches; end if;
    item := jsonb_strip_nulls(jsonb_build_object('explanation', op->'explanation', 'review_unit', op->'review_unit'));
    update public.assessment_questions set content = content || item where id = target and not (content @> item);
    if op ? 'correct_answer' then
      update public.assessment_questions set correct_answer = op->'correct_answer'
      where id = target and correct_answer is distinct from op->'correct_answer';
    end if;
    if op ? 'prompt_en' then
      update public.assessment_questions set prompt_en = op->>'prompt_en' where id = target and prompt_en is distinct from op->>'prompt_en';
    end if;
  end loop;

  for op in select value from jsonb_array_elements(payload->'newAssessmentQuestions') loop
    select count(*), min(a.id::text)::uuid into matches, assessment from public.assessments a
    where a.cefr_level_id = level and a.week_number = (op->>'week')::int;
    if matches <> 1 then raise exception 'Assessment for week % found % times', op->>'week', matches; end if;
    if not exists (select 1 from public.assessment_questions where assessment_id = assessment and sort_order = (op->>'sort_order')::int) then
      insert into public.assessment_questions (assessment_id, skill, prompt, prompt_en, content, correct_answer, max_score, grading_mode, sort_order)
      values (assessment, op->>'skill', op->>'prompt', op->>'prompt_en', op->'content', op->'correct_answer',
              (op->>'max_score')::numeric, op->>'grading_mode', (op->>'sort_order')::int);
    end if;
  end loop;
end;
$quality$;

-- Operator-only, like the other curriculum maintenance functions (00042).
revoke all on function public.apply_a1_quality_corrections() from public, anon, authenticated, service_role;
`;
writeFileSync('supabase/migrations/00049_a1_quality_corrections.sql', sql.replace(/\r\n/g, '\n'));
console.log(`Wrote 00049 (${json.length} bytes of payload)`);
