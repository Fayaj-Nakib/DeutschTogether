-- Operator session only, AFTER BEGIN. Temporary snapshots never leave this session.
-- Blocks writes during the short reconciliation/review window; SELECT remains available.
create temporary table recovery_before (relation_name text, payload jsonb) on commit drop;
create temporary table recovery_relations (schema_name text, table_name text, content boolean) on commit drop;
insert into recovery_relations
select schemaname, tablename, tablename = any(array[
  'languages','cefr_levels','courses','modules','lessons','vocabulary','exercises',
  'curriculum_resources','competencies','competency_prerequisites','grammar_patterns',
  'exercise_competencies','exercise_grammar_patterns','assessments','assessment_questions',
  'exercise_prompt_aliases'])
from pg_tables where schemaname='public'
union all select 'auth','users',false
union all select 'auth','identities',false;
do $snapshot$
declare r record;
begin
  for r in select * from recovery_relations order by schema_name,table_name loop
    execute format('lock table %I.%I in share row exclusive mode',r.schema_name,r.table_name);
    execute format('insert into pg_temp.recovery_before select %L,to_jsonb(t) from %I.%I t',
      r.schema_name||'.'||r.table_name,r.schema_name,r.table_name);
  end loop;
end;
$snapshot$;
