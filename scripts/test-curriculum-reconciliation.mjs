import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sql, tables, snapshotQuery } from './curriculum-db.mjs';
const canonical = JSON.parse(readFileSync('tests/fixtures/canonical-curriculum.json', 'utf8'));
const migration = readFileSync('supabase/migrations/00046_canonical_curriculum_reconciliation.sql', 'utf8');
const expansion = readFileSync('supabase/migrations/00047_a1_pedagogy_expansion.sql', 'utf8');
const quality = readFileSync('supabase/migrations/00049_a1_quality_corrections.sql', 'utf8');
const identity = readFileSync('supabase/migrations/00050_stable_exercise_identity.sql', 'utf8');
const preservationBefore = readFileSync('supabase/verification/curriculum_preservation_before.sql','utf8');
const preservationAfter = readFileSync('supabase/verification/curriculum_preservation_after.sql','utf8');
const acceptance = readFileSync('supabase/verification/curriculum_assertions.sql','utf8');
const expandedReference = JSON.parse(sql(snapshotQuery()));
assert.equal(expandedReference.lessons.length,60,'Run this regression on a clean, seeded local database');
assert.equal(expandedReference.exercises.length,372,'Unexpected local reference content');
assert.equal(expandedReference.competencies.length,27,'Remove test fixtures with a local reset before this regression');
const original = readFileSync('tests/fixtures/legacy-six-lessons.sql','utf8');
const learnerTables = ['profiles','learner_preferences','enrollments','lesson_progress','exercise_attempts',
  'flashcards','flashcard_reviews','assessment_attempts','assessment_answers','daily_assignments',
  'competency_evidence','competency_progress','user_roles'];
const learnerSnapshot = `select jsonb_build_object(${learnerTables.map(t => `'${t}', (select coalesce(jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text), '[]') from public.${t} x)`).join(',')},
  'auth_users',(select coalesce(jsonb_agg(to_jsonb(x) order by id),'[]') from auth.users x),
  'auth_identities',(select coalesce(jsonb_agg(to_jsonb(x) order by id),'[]') from auth.identities x),
  'custom_vocabulary',(select coalesce(jsonb_agg(to_jsonb(x) order by id),'[]') from public.vocabulary x where is_custom));`;
const learners = `
insert into public.beta_invitations(email) values ('recovery-one@example.test'), ('recovery-two@example.test') on conflict do nothing;
insert into auth.users(id,email,raw_user_meta_data) values
 ('10000000-0000-4000-8000-000000000001','recovery-one@example.test','{"display_name":"Recovery One"}'),
 ('10000000-0000-4000-8000-000000000002','recovery-two@example.test','{"display_name":"Recovery Two"}');
insert into public.enrollments(user_id,course_id)
 select u.id,c.id from auth.users u cross join public.courses c where u.email like 'recovery-%@example.test';
insert into public.lesson_progress(user_id,lesson_id,status,started_at)
 select u.id,l.id,'in_progress',now() from auth.users u cross join public.lessons l where u.email like 'recovery-%@example.test';
select set_config('app.trusted_lesson_completion','true',true);
update public.lesson_progress set status='completed',completed_at=now(),score=100,is_mastered=true where user_id='10000000-0000-4000-8000-000000000001';
insert into public.exercise_attempts(user_id,exercise_id,response)
 select '10000000-0000-4000-8000-000000000001',id,'{"index":0}' from public.exercises where type='multiple_choice';
insert into public.flashcards(user_id,vocabulary_id,repetitions,interval_days)
 select '10000000-0000-4000-8000-000000000001',id,3,7 from public.vocabulary where not is_custom;
insert into public.flashcard_reviews(flashcard_id,user_id,rating,interval_before,interval_after)
 select id,user_id,'good',3,7 from public.flashcards where user_id='10000000-0000-4000-8000-000000000001';
insert into public.daily_assignments(user_id,assignment_date,lesson_id,exercise_ids)
 select '10000000-0000-4000-8000-000000000001',current_date,l.id,array(select e.id from public.exercises e where e.lesson_id=l.id)
 from public.lessons l order by l.sort_order limit 1;
insert into public.vocabulary(language_id,german_word,english_meaning,is_custom,owner_id)
 select id,'mein eigenes Wort','my own word',true,'10000000-0000-4000-8000-000000000001' from public.languages where code='de';
insert into public.assessment_attempts(user_id,assessment_id,status,total_score,max_score)
 select '10000000-0000-4000-8000-000000000001',id,'graded',5,10 from public.assessments;
insert into public.assessment_answers(attempt_id,question_id,response,score,graded_by)
 select a.id,q.id,'{"index":0}',0,'auto' from public.assessment_attempts a join public.assessment_questions q on q.assessment_id=a.assessment_id
 where a.user_id='10000000-0000-4000-8000-000000000001';
`;
function normalize(data) {
  const ids = new Map();
  const replace = value => {
    if (typeof value === 'string') return ids.get(value) ?? value;
    if (Array.isArray(value)) return value.map(replace);
    if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(k => [k,replace(value[k])]));
    return value;
  };
  const keys = {
    languages:['code'],cefr_levels:['language_id','code'],courses:['cefr_level_id'],modules:['course_id','week_number'],
    lessons:['module_id','sort_order'],vocabulary:['lesson_id','german_word'],exercises:['lesson_id','type','prompt'],
    curriculum_resources:['lesson_id','url'],competencies:['code'],competency_prerequisites:['competency_id','prerequisite_id'],
    grammar_patterns:['code'],exercise_competencies:['exercise_id','competency_id'],exercise_grammar_patterns:['exercise_id','grammar_pattern_id'],
    assessments:['cefr_level_id','week_number'],assessment_questions:['assessment_id','sort_order'],
  };
  const result = {};
  for(const t of tables) {
    result[t] = new Map();
    for(const row of data[t]) {
      if(row.is_custom) continue;
      const key = t + ':' + keys[t].map(k=>replace(row[k])).join('|');
      if(row.id) ids.set(row.id,key);
      const clean = {...row}; delete clean.id; delete clean.created_at; delete clean.updated_at;
      result[t].set(key,replace(clean));
    }
  }
  return result;
}
const expected = normalize(canonical);
for(const scenario of ['original-six','partial','redesigned','expanded-partial']) {
  const legacyUpdates = ['00022_assessment_types_and_practice_content.sql',
    '00023_lesson_teach_demonstrate_content.sql', '00025_fix_literal_newline_escapes.sql',
    '00026_exercise_prompt_en.sql', '00028_roleplay_dialogue_translations.sql',
    '00029_fill_blank_alternate_spellings.sql'].map(f=>readFileSync(`supabase/migrations/${f}`,'utf8')).join('\n');
  const setup = ['redesigned','expanded-partial'].includes(scenario) ? '' : `truncate public.languages cascade; ${original} ${legacyUpdates}`;
  const partial = scenario === 'partial' ? `
    ${readFileSync('supabase/migrations/00041_curriculum_production_transition.sql','utf8')}
    select public.apply_curriculum_transition();
    -- A published module with two lesson shells and missing individual content.
    delete from public.assessment_questions where assessment_id in (select id from public.assessments where week_number=8) and sort_order=2;
    delete from public.exercises where lesson_id in (select l.id from public.lessons l join public.modules m on m.id=l.module_id where m.week_number=3) and type='fill_blank';
    delete from public.vocabulary where lesson_id in (select l.id from public.lessons l join public.modules m on m.id=l.module_id where m.week_number=5) and german_word='die Hose';
    update public.modules set status='planned' where week_number=2;
    update public.lessons set status='draft' where module_id in (select id from public.modules where week_number=2);
  ` : scenario === 'expanded-partial' ? `
    update public.lessons set status='draft',estimated_minutes=60 where title='Meet someone new';
    update public.exercises set status='draft',content='{}' where lesson_id in(select id from public.lessons where title='Meet someone new') and type='reading_comprehension';
    delete from public.exercises where lesson_id in(select id from public.lessons where title='Meet someone new') and type='fill_blank';
  ` : '';
  const output = sql(`begin; set local client_min_messages=warning; ${migration} ${expansion} ${quality} ${identity} ${setup} ${partial} ${learners}
    ${preservationBefore}
    ${snapshotQuery()} ${learnerSnapshot}
    select public.reconcile_a1_curriculum(); ${snapshotQuery()} ${learnerSnapshot}
    select public.reconcile_a1_curriculum(); ${snapshotQuery()} ${learnerSnapshot}
    select public.apply_a1_pedagogy_updates(); select public.apply_a1_quality_corrections(); select public.apply_a1_wording_corrections(); ${snapshotQuery()} ${learnerSnapshot}
    select public.apply_a1_pedagogy_updates(); select public.apply_a1_quality_corrections(); select public.apply_a1_wording_corrections(); ${snapshotQuery()} ${learnerSnapshot}
    select public.reconcile_a1_curriculum(); select public.apply_a1_pedagogy_updates(); select public.apply_a1_quality_corrections(); select public.apply_a1_wording_corrections(); ${snapshotQuery()} ${learnerSnapshot}
    -- Prompt edits (as an admin would make them) must keep the exercise ID: a full
    -- release sequence afterwards may not insert a duplicate under the old prompt.
    update public.exercises set prompt = prompt || ' (überarbeitet)'
      where id = (select e.id from public.exercises e join public.lessons l on l.id=e.lesson_id
        join public.modules m on m.id=l.module_id where m.week_number=3 and e.type='fill_blank' order by e.sort_order limit 1);
    update public.exercises set prompt = 'Hör zu: Welche Buchstaben hörst du? (neu)' where prompt = 'Hör zu: Welche Buchstaben hörst du?';
    select public.reconcile_a1_curriculum(); select public.apply_a1_pedagogy_updates(); select public.apply_a1_quality_corrections(); select public.apply_a1_wording_corrections(); ${snapshotQuery()} ${learnerSnapshot}
    ${acceptance} ${preservationAfter}
    rollback;`);
  const [before, usersBefore, after, usersAfter, twice, usersTwice, expanded, usersExpanded, expandedTwice, usersExpandedTwice, combined, usersCombined, renamed, usersRenamed] = output.split('\n').filter(s=>s.startsWith('{')).map(s=>JSON.parse(s));
  if(scenario==='original-six') {
    assert.equal(before.lessons.length,6); assert.equal(before.assessments.length,2);
    assert.equal(before.modules.filter(m=>m.status==='planned').length,10);
  }
  assert.deepEqual(usersBefore,usersAfter,`${scenario}: learner records changed`);
  assert.deepEqual(usersBefore,usersTwice,`${scenario}: learner records changed on repeat`);
  assert.deepEqual(after,twice,`${scenario}: repeated execution changed content`);
  for(const t of tables) {
    for(const row of before[t]) if(row.id) assert(after[t].some(r=>r.id===row.id),`${scenario}: removed ${t} ${row.id}`);
  }
  for(const exercise of before.exercises.filter(e=>e.type==='sentence_order')) {
    // Checked after the FULL release sequence: between steps the reconciler briefly restores
    // canonical text that a later correction (00050 "um die Stelle") deliberately changes.
    const restored=expanded.exercises.find(e=>e.id===exercise.id);
    assert.deepEqual(restored.correct_answer,exercise.correct_answer,`${scenario}: reused an exercise ID for a different sentence task`);
  }
  const actual = normalize(after);
  if(['original-six','partial'].includes(scenario)) for(const t of tables) {
    assert.equal(after[t].filter(r=>!r.is_custom).length,canonical[t].length,`${scenario}: unexpected duplicate or missing ${t}`);
  }
  for(const t of tables) for(const [key,value] of expected[t]) {
    const row = actual[t].get(key);
    assert(row,`${scenario}: missing canonical row ${key}`);
    assert.deepEqual(Object.fromEntries(Object.keys(value).map(k=>[k,row[k]])),value,`${scenario}: canonical mismatch ${key}`);
  }
  assert.deepEqual(usersBefore,usersExpanded);
  assert.deepEqual(usersBefore,usersExpandedTwice);
  assert.deepEqual(expanded,expandedTwice,`${scenario}: expansion not idempotent`);
  assert.deepEqual(usersBefore,usersCombined,`${scenario}: combined repeat changed learner records`);
  assert.deepEqual(normalize(expanded),normalize(combined),`${scenario}: combined repeat changed content`);
  for(const t of tables) {
    assert.equal(expanded[t].length,combined[t].length,`${scenario}: combined repeat duplicated ${t}`);
    for(const row of expanded[t]) if(row.id) assert(combined[t].some(r=>r.id===row.id),`${scenario}: combined repeat replaced an ID`);
  }
  // Renamed prompts: same rows, same IDs, learner rows untouched, no duplicate.
  assert.deepEqual(usersBefore,usersRenamed,`${scenario}: prompt rename changed learner records`);
  for(const t of tables) {
    assert.equal(renamed[t].length,combined[t].length,`${scenario}: prompt rename then release sequence duplicated ${t}`);
    for(const row of combined[t]) if(row.id) assert(renamed[t].some(r=>r.id===row.id),`${scenario}: prompt rename replaced an ID in ${t}`);
  }
  assert.deepEqual(normalize(renamed).exercises,normalize(combined).exercises,`${scenario}: canonical prompts not restored after rename`);
  for(const e of renamed.exercises) assert(!e.prompt.startsWith('Komplettiere: '),`${scenario}: wording correction missing`);
  const finalExpected = normalize(expandedReference), finalActual = normalize(expanded);
  for(const t of tables) for(const [key,value] of finalExpected[t]) assert.deepEqual(finalActual[t].get(key),value,`${scenario}: expanded parity ${key}`);
  console.log(`${scenario}: parity, all existing IDs, learner records, repeat execution PASS; ${after.lessons.length} lessons / ${after.exercises.length} exercises`);
  console.log(`  Expanded parity PASS: ${expanded.lessons.length} lessons / ${expanded.exercises.length} exercises`);
}

// Rollback: every scenario ran inside BEGIN ... ROLLBACK. The database must be
// exactly as it was before the run (content and learner tables).
const afterAll = JSON.parse(sql(snapshotQuery()));
assert.deepEqual(afterAll, expandedReference, 'Rolled-back release sequence left changes behind');
console.log('Rollback PASS: database identical to its state before the run');
