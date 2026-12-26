import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sql, snapshotQuery } from './curriculum-db.mjs';
const read = name => readFileSync(`supabase/verification/${name}`,'utf8');
const before = read('curriculum_preservation_before.sql');
const after = read('curriculum_preservation_after.sql');
const acceptance = read('curriculum_assertions.sql');
const review = read('reconcile_review.psql');
assert(!/^\s*commit\s*;/im.test(review),'Review script must never commit automatically');
assert(review.indexOf('curriculum_acceptance.sql') < review.indexOf('curriculum_preservation_after.sql'));
const initial = sql(snapshotQuery());
// Execute the actual psql review script, resolving its relative includes locally.
sql(review.replace(/^\\ir (.+)$/gm,(_,file)=>read(file.trim()))+'\nrollback;');
assert.equal(sql(snapshotQuery()),initial,'Rehearsal did not roll back');
for(const [name,change,check,message] of [
  ['missing content','delete from public.exercises where id=(select id from public.exercises limit 1);',acceptance,/Canonical counts differ/],
  ['exposed procedure','grant execute on function public.reconcile_a1_curriculum() to authenticated;',acceptance,/Unexpected EXECUTE grant/],
  ['changed learner/config row',"insert into public.beta_invitations(email) values ('release-guard@example.test');",after,/Preservation failed/],
  ['lost prompt history','delete from public.exercise_prompt_aliases where ctid=(select ctid from public.exercise_prompt_aliases limit 1);',after,/prompt history lost/],
  ['duplicate exercise identity',`update public.exercises e set prompt=(select b.prompt from public.exercises b where b.lesson_id=e.lesson_id and b.type=e.type and b.id<>e.id order by b.id limit 1)
    where e.id=(select a.id from public.exercises a where exists(select 1 from public.exercises b where b.lesson_id=a.lesson_id and b.type=a.type and b.id<>a.id) order by a.id limit 1);`,acceptance,/Duplicate exercise identity/],
]) {
  assert.throws(()=>sql(`begin; ${before} ${change} ${check} rollback;`),message,name);
  assert.equal(sql(snapshotQuery()),initial,`${name}: failed transaction leaked content changes`);
  console.log(`${name}: blocked and rolled back`);
}
assert.equal(sql("select count(*) from public.beta_invitations where email='release-guard@example.test';").trim(),'0');
sql(`begin; ${acceptance} rollback;`);
console.log('Interactive review script, acceptance ordering, preservation and rollback gates PASS');
