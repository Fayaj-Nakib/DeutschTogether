-- Read-only acceptance checks. Run as SQL operator inside the recovery transaction.
select m.week_number as unit, m.status,
  count(distinct l.id) as lessons, count(e.id) as exercises,
  count(distinct l.id) filter(where l.status <> 'published') as unpublished_lessons,
  count(e.id) filter(where e.status <> 'published') as unpublished_exercises
from public.modules m join public.courses c on c.id=m.course_id
join public.cefr_levels lv on lv.id=c.cefr_level_id join public.languages g on g.id=lv.language_id
left join public.lessons l on l.module_id=m.id left join public.exercises e on e.lesson_id=l.id
where g.code='de' and lv.code='A1'
group by m.week_number,m.status order by m.week_number;

select 'lessons' as entity,count(*) from public.lessons
union all select 'exercises',count(*) from public.exercises
union all select 'shared_vocabulary',count(*) from public.vocabulary where not is_custom
union all select 'competencies',count(*) from public.competencies
union all select 'prerequisites',count(*) from public.competency_prerequisites
union all select 'grammar_patterns',count(*) from public.grammar_patterns
union all select 'assessments',count(*) from public.assessments;

-- Both queries should return zero rows for the canonical course.
select l.id,l.title from public.lessons l
join public.modules m on m.id=l.module_id join public.courses c on c.id=m.course_id
join public.cefr_levels lv on lv.id=c.cefr_level_id join public.languages g on g.id=lv.language_id
where g.code='de' and lv.code='A1' and not exists(select 1 from public.exercises e where e.lesson_id=l.id);
select e.id,v.value as missing_vocabulary_id from public.exercises e
cross join lateral jsonb_array_elements_text(e.content->'vocabulary_ids') v(value)
where not exists(select 1 from public.vocabulary w where w.id::text=v.value);

select r.role_name,f.function_name,has_function_privilege(r.role_name,f.function_name,'execute') as may_execute
from (values('anon'),('authenticated'),('service_role')) r(role_name)
cross join (values('public.reconcile_a1_curriculum()'),('public.apply_a1_pedagogy_updates()'),('public.apply_a1_quality_corrections()'),
  ('public.apply_a1_wording_corrections()'),('public.record_exercise_prompt_alias()')) f(function_name);
-- All fifteen permission rows must be false.

select 'enrollments' as learner_entity,count(*) from public.enrollments
union all select 'lesson_progress',count(*) from public.lesson_progress
union all select 'exercise_attempts',count(*) from public.exercise_attempts
union all select 'flashcards',count(*) from public.flashcards
union all select 'flashcard_reviews',count(*) from public.flashcard_reviews
union all select 'assessment_attempts',count(*) from public.assessment_attempts
union all select 'assessment_answers',count(*) from public.assessment_answers;
