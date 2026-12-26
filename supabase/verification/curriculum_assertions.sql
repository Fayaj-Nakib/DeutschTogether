-- Strict canonical release gate. Unknown extra A1 content requires a separate reviewed
-- acceptance plan; never delete it or weaken this gate just to reach the expected counts.
do $acceptance$
declare c uuid; lv uuid; actual bigint[]; role_name text; function_name text;
begin
  if (select count(*) from public.courses c join public.cefr_levels l on l.id=c.cefr_level_id
    join public.languages g on g.id=l.language_id where g.code='de' and l.code='A1') <> 1 then
    raise exception 'Expected exactly one German A1 course';
  end if;
  select c.id,c.cefr_level_id into c,lv from public.courses c join public.cefr_levels l on l.id=c.cefr_level_id
    join public.languages g on g.id=l.language_id where g.code='de' and l.code='A1';
  actual := array[
    (select count(*) from public.modules where course_id=c),
    (select count(*) from public.lessons l join public.modules m on m.id=l.module_id where m.course_id=c),
    (select count(*) from public.exercises e join public.lessons l on l.id=e.lesson_id join public.modules m on m.id=l.module_id where m.course_id=c),
    (select count(*) from public.vocabulary where cefr_level_id=lv and not is_custom),
    (select count(*) from public.competencies where cefr_level_id=lv),
    (select count(*) from public.competency_prerequisites p join public.competencies cp on cp.id=p.competency_id where cp.cefr_level_id=lv),
    (select count(*) from public.grammar_patterns where cefr_level_id=lv),
    (select count(*) from public.assessments where cefr_level_id=lv)
  ];
  if actual <> array[18,60,372,230,27,21,16,8]::bigint[] then
    raise exception 'Canonical counts differ: %; ROLLBACK and inspect extra/missing content',actual;
  end if;
  if exists(select 1 from public.modules where course_id=c and status<>'published')
    or exists(select 1 from public.lessons l join public.modules m on m.id=l.module_id where m.course_id=c and
      (l.status<>'published' or not exists(select 1 from public.exercises e where e.lesson_id=l.id)))
    or exists(select 1 from public.exercises e join public.lessons l on l.id=e.lesson_id join public.modules m on m.id=l.module_id
      where m.course_id=c and e.status<>'published')
    or exists(select 1 from public.courses where id=c and status<>'published')
    or exists(select 1 from public.assessments where cefr_level_id=lv and status<>'published') then
    raise exception 'Publication or empty-lesson check failed';
  end if;
  if exists(select 1 from public.exercises e cross join lateral jsonb_array_elements_text(e.content->'vocabulary_ids') v(value)
    where not exists(select 1 from public.vocabulary w where w.id::text=v.value)) then
    raise exception 'Broken embedded vocabulary reference';
  end if;
  if exists(select 1 from public.exercises group by lesson_id,type,prompt having count(*)>1) then
    raise exception 'Duplicate exercise identity (lesson, type, prompt)';
  end if;
  if exists(select 1 from public.exercises where prompt like 'Komplettiere: %')
    or exists(select 1 from public.assessment_questions where prompt like 'Komplettiere: %') then
    raise exception 'Wording corrections (apply_a1_wording_corrections) were not applied';
  end if;
  foreach role_name in array array['anon','authenticated','service_role'] loop
    foreach function_name in array array['public.apply_curriculum_transition()','public.add_foundations_unit0()',
      'public.reconcile_a1_curriculum()','public.apply_a1_pedagogy_updates()',
      'public.apply_a1_quality_corrections()','public.apply_a1_wording_corrections()',
      'public.record_exercise_prompt_alias()'] loop
      if has_function_privilege(role_name,function_name,'execute') then
        raise exception 'Unexpected EXECUTE grant: % / %',role_name,function_name;
      end if;
    end loop;
  end loop;
end;
$acceptance$;
