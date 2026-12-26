-- Must run in the SAME transaction as curriculum_preservation_before.sql.
-- Learner/account/config rows must be byte-equivalent as jsonb, not merely equal counts.
-- Content rows may change, but every existing content ID must survive.
do $preservation$
declare r record; changed boolean;
begin
  for r in select * from pg_temp.recovery_relations order by schema_name,table_name loop
    if r.content then
      execute format('select exists(select 1 from pg_temp.recovery_before b where relation_name=%L
        and payload ? ''id'' and not exists(select 1 from %I.%I t where to_jsonb(t)->>''id''=b.payload->>''id''))',
        r.schema_name||'.'||r.table_name,r.schema_name,r.table_name) into changed;
    else
      execute format('select exists(
        (select payload from pg_temp.recovery_before where relation_name=%L except all select to_jsonb(t) from %I.%I t)
        union all (select to_jsonb(t) from %I.%I t except all select payload from pg_temp.recovery_before where relation_name=%L))',
        r.schema_name||'.'||r.table_name,r.schema_name,r.table_name,
        r.schema_name,r.table_name,r.schema_name||'.'||r.table_name) into changed;
    end if;
    if changed then raise exception 'Preservation failed for %.%: ROLLBACK required',r.schema_name,r.table_name; end if;
  end loop;
  -- Prompt history (00050) may only grow: losing a row could let a later
  -- reconciliation duplicate a renamed exercise.
  if exists(select 1 from pg_temp.recovery_before b where b.relation_name='public.exercise_prompt_aliases'
    and not exists(select 1 from public.exercise_prompt_aliases a
      where a.exercise_id::text=b.payload->>'exercise_id' and a.prompt=b.payload->>'prompt')) then
    raise exception 'Exercise prompt history lost: ROLLBACK required';
  end if;
  if exists(
    (select payload from pg_temp.recovery_before where relation_name='public.vocabulary' and (payload->>'is_custom')::boolean
      except all select to_jsonb(v) from public.vocabulary v where is_custom)
    union all
    (select to_jsonb(v) from public.vocabulary v where is_custom
      except all select payload from pg_temp.recovery_before where relation_name='public.vocabulary' and (payload->>'is_custom')::boolean)
  ) then raise exception 'Custom vocabulary changed: ROLLBACK required'; end if;
end;
$preservation$;
