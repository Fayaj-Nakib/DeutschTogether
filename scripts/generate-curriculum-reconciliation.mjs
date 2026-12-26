// Deterministically rebuild the unapplied migration from its reviewed, frozen
// baseline fixture. That fixture was captured from a clean local seed + 00045.
// Never regenerate an already-applied migration; create a new numbered one.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { tables } from './curriculum-db.mjs';
// aliases: true emits the 00050 variant, which also matches an exercise by any
// prompt it previously had (public.exercise_prompt_aliases), so editing a prompt
// never makes a later reconcile insert a duplicate. Exact prompt matches win.
export function buildReconciliation({ aliases = false } = {}) {
const data = JSON.parse(readFileSync('tests/fixtures/canonical-curriculum.json','utf8'));
const keys = {
  languages: ['code'], cefr_levels: ['language_id', 'code'], courses: ['cefr_level_id'],
  modules: ['course_id', 'week_number'], lessons: ['module_id', 'sort_order'],
  vocabulary: ['lesson_id', 'german_word', 'is_custom', 'owner_id'],
  exercises: ['lesson_id', 'type', 'prompt'], curriculum_resources: ['lesson_id', 'url'],
  competencies: ['code'], competency_prerequisites: ['competency_id', 'prerequisite_id'],
  grammar_patterns: ['code'], exercise_competencies: ['exercise_id', 'competency_id'],
  exercise_grammar_patterns: ['exercise_id', 'grammar_pattern_id'],
  assessments: ['cefr_level_id', 'week_number'], assessment_questions: ['assessment_id', 'sort_order'],
};
const foreign = new Set(['language_id','cefr_level_id','course_id','module_id','lesson_id',
  'exercise_id','competency_id','prerequisite_id','grammar_pattern_id','assessment_id']);
let body = '';
for (const table of tables) {
  const rows = data[table];
  if (!rows.length) throw Error(`Empty canonical table: ${table}`);
  rows.sort((a,b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const columns = Object.keys(rows[0]).filter(k => !['id','created_at','updated_at'].includes(k));
  for (const row of rows) { delete row.created_at; delete row.updated_at; }
  const predicate = keys[table].map(k => `t.${k} is not distinct from r.${k}`).join(' and ');
  const hasId = 'id' in rows[0];
  body += `
  -- ${table}: natural identity; ambiguous matches abort the entire transaction.
  for source in select value from jsonb_array_elements($payload$${JSON.stringify(rows)}$payload$::jsonb) loop
    item := source;
    ${columns.filter(k => foreign.has(k)).map(k => `if item->>'${k}' is not null then
      select target into mapped from pg_temp.curriculum_id_map where origin = (item->>'${k}')::uuid;
      if mapped is null then raise exception 'Unmapped ${table}.${k}'; end if;
      item := jsonb_set(item, '{${k}}', to_jsonb(mapped));
    end if;`).join('\n    ')}
    ${table === 'exercises' ? `if item->'content' ? 'vocabulary_ids' then
      select coalesce(jsonb_agg(m.target order by v.ordinality), '[]') into ids
      from jsonb_array_elements_text(item->'content'->'vocabulary_ids') with ordinality v(value, ordinality)
      join pg_temp.curriculum_id_map m on m.origin = v.value::uuid;
      item := jsonb_set(item, '{content,vocabulary_ids}', ids);
    end if;` : ''}
    select count(*), ${hasId ? 'min(t.id::text)::uuid' : 'null::uuid'} into matches, target_id
    from public.${table} t, jsonb_populate_record(null::public.${table}, item) r
    where ${predicate};
    ${table === 'exercises' && aliases ? `-- A renamed exercise keeps its ID: match a prompt it had before.
    if matches = 0 then
      select count(*), min(t.id::text)::uuid into matches, target_id
      from public.exercises t, jsonb_populate_record(null::public.exercises, item) r
      where t.lesson_id = r.lesson_id and t.type = r.type
        and exists (select 1 from public.exercise_prompt_aliases a where a.exercise_id = t.id and a.prompt = r.prompt)
        and not exists (select 1 from pg_temp.curriculum_id_map x where x.target = t.id);
    end if;
    ` : ''}${table === 'exercises' ? `-- Original unsplit lessons retain their exercise IDs when the second half moves.
    if matches = 0 then
      select count(*), min(t.id::text)::uuid into matches, target_id
      from public.exercises t join public.lessons old_l on old_l.id = t.lesson_id,
        jsonb_populate_record(null::public.exercises, item) r,
        public.lessons new_l
      where new_l.id = r.lesson_id and old_l.module_id = new_l.module_id
        and exists(select 1 from public.modules m where m.id=new_l.module_id and m.week_number between 2 and 17)
        and t.type = r.type and (t.prompt = r.prompt or (
          r.type = 'explanation' and t.stage = r.stage and t.prompt in (
            'Grammar focus: asking and giving age, and numbers 0-21',
            'Worked example: reading a registration form',
            'Grammar focus: "möchten" (would like) and ordering politely',
            'Grammar focus: separable verbs, and telling the time with "um ... Uhr"',
            'Worked example: buying clothes',
            'Worked example: describing a daily routine',
            'Grammar focus: "kosten", "bezahlen", and asking about price')))
        and not exists (select 1 from pg_temp.curriculum_id_map x where x.target = t.id);
    end if;` : ''}
    if matches > 1 then raise exception 'Ambiguous ${table} identity: %', source; end if;
    if matches = 0 then
      ${hasId ? `target_id := gen_random_uuid();
      item := jsonb_set(item, '{id}', to_jsonb(target_id));` : ''}
      insert into public.${table} (${[...(hasId ? ['id'] : []), ...columns].join(', ')})
      select ${[...(hasId ? ['id'] : []), ...columns].map(k => `r.${k}`).join(', ')}
      from jsonb_populate_record(null::public.${table}, item) r;
    else
      update public.${table} t set ${columns.map(k => `${k} = r.${k}`).join(', ')}
      from jsonb_populate_record(null::public.${table}, item) r
      where ${hasId ? 't.id = target_id' : predicate}
        and (${columns.map(k => `t.${k}`).join(', ')}) is distinct from (${columns.map(k => `r.${k}`).join(', ')});
    end if;
    ${hasId ? `insert into pg_temp.curriculum_id_map values ((source->>'id')::uuid, target_id);` : ''}
  end loop;
`;
}
const header = `-- Generated by scripts/generate-curriculum-reconciliation.mjs after a clean local reset.
-- Frozen canonical data; review changes to this file as curriculum changes.
-- No learner table is written, no row is deleted, and existing content IDs survive.
-- Installation defines an operator-only procedure; it DOES NOT reconcile production.
-- Run in a transaction after backup and approved preflight. Unknown duplicate natural
-- identities cause a rollback rather than choosing an arbitrary course/lesson.
`;
const fn = `create or replace function public.reconcile_a1_curriculum()
returns void language plpgsql security invoker set search_path = pg_catalog, public
as $reconcile$
declare source jsonb; item jsonb; ids jsonb; mapped uuid; target_id uuid; matches int;
begin
  lock table ${tables.map(t => `public.${t}`).join(', ')} in share row exclusive mode;
  if exists (select 1 from public.courses c join public.cefr_levels l on l.id=c.cefr_level_id join public.languages g on g.id=l.language_id
    where g.code='de' and l.code='A1' and c.title not in ('A1 Foundations','A1 Foundations - 16-Week Plan','A1 Foundations — 16-Week Plan','A1 Foundations – 16-Week Plan')) then
    raise exception 'Unrecognised A1 course: operator mapping review required';
  end if;
  create temporary table curriculum_id_map (origin uuid primary key, target uuid not null) on commit drop;
${body}
  drop table pg_temp.curriculum_id_map;
end;
$reconcile$;
revoke all on function public.reconcile_a1_curriculum() from public, anon, authenticated, service_role;
`;
return { header, fn, data };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { header, fn, data } = buildReconciliation();
  writeFileSync('supabase/migrations/00046_canonical_curriculum_reconciliation.sql', header + fn);
  writeFileSync('tests/fixtures/canonical-curriculum.json', JSON.stringify(data, null, 2) + '\n');
  console.log(Object.fromEntries(tables.map(t => [t, data[t].length])));
}
