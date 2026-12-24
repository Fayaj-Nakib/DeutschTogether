// Deliberately hard-coded to the local Docker container: no remote URL support.
import { execFileSync } from 'node:child_process';
export function sql(query) {
  return execFileSync('docker', ['exec', '-i', 'supabase_db_deutschtogether',
    'psql', '-X', '-qAt', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'postgres'],
  { input: query, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
}
export const tables = ['languages', 'cefr_levels', 'courses', 'modules', 'lessons',
  'vocabulary', 'exercises', 'curriculum_resources', 'competencies', 'competency_prerequisites',
  'grammar_patterns', 'exercise_competencies', 'exercise_grammar_patterns', 'assessments', 'assessment_questions'];
export function snapshotQuery() {
  return `select jsonb_build_object(${tables.map(t => `'${t}', (select coalesce(jsonb_agg(to_jsonb(r) order by ${['competency_prerequisites'].includes(t) ? 'competency_id, prerequisite_id' : 'id'}), '[]') from public.${t} r)`).join(',')});`;
}
