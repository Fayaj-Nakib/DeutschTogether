-- Hosted-beta finding: assessments had no way to distinguish a low-stakes
-- beginner practice check from a weekly checkpoint from a formal
-- exam-style test, and no prerequisite signal at all -- there was exactly
-- one seeded assessment (a Week 1-4 checkpoint). Adds an explicit type and
-- a simple "recommended after this week" prerequisite. This is
-- display-only, matching the brief's "recommend assessments after the
-- relevant material and show prerequisites" wording -- it does not add a
-- hard access gate; RLS still lets a learner attempt any published
-- assessment, same as before.
alter table public.assessments
  add column if not exists assessment_type text not null default 'checkpoint'
  check (assessment_type in ('practice', 'checkpoint', 'exam')),
  add column if not exists recommended_after_week int;

update public.assessments
set assessment_type = 'checkpoint', recommended_after_week = 4
where title = 'Week 1-4 Checkpoint: Greetings, Origins, Numbers, Food';

-- Hosted-beta finding: assessment questions were displayed directly in
-- German, including the *instruction* wrapping each question (e.g. "Wie
-- sagt man ... auf Deutsch?"), which an absolute beginner may not yet be
-- able to parse, even though the vocabulary/options actually being tested
-- are correctly in German. Adds a parallel English-instruction column;
-- the German content being tested is unchanged, and `prompt` (the
-- original German framing) is kept for a learner who prefers explanations
-- in German (preferred_explanation_language = 'de').
alter table public.assessment_questions add column if not exists prompt_en text;

update public.assessment_questions set prompt_en = 'How do you say "Hello" (informal) in German?'
  where prompt = 'Wie sagt man "Hello" (informal) auf Deutsch?';
update public.assessment_questions set prompt_en = 'What does "kommen aus" mean?'
  where prompt = 'Was bedeutet "kommen aus"?';
update public.assessment_questions set prompt_en = 'Complete: Ich ___ zwanzig Jahre alt. (the verb "to be")'
  where prompt = 'Komplettiere: Ich ___ zwanzig Jahre alt.';
update public.assessment_questions set prompt_en = 'Read: "Ich möchte einen Kaffee, bitte." What does the person want?'
  where prompt = 'Lies: "Ich möchte einen Kaffee, bitte." Was möchte die Person?';
update public.assessment_questions set prompt_en = 'Write 2-3 sentences: introduce yourself and say where you are from.'
  where prompt = 'Schreib 2-3 Sätze: Stelle dich vor und sag, woher du kommst.';
update public.assessment_questions set prompt_en = 'Speak for 30 seconds: order something to eat and drink at a cafe.'
  where prompt = 'Sprich 30 Sekunden: Bestelle etwas zu essen und trinken im Café.';

-- New: a second, low-stakes "practice" assessment distinct from the
-- existing checkpoint, covering only Week 1-2 content, so the three
-- assessment types aren't just a label with one real instance. Original
-- content, written for this migration.
do $$
declare
  v_a1_id uuid;
  v_assessment_id uuid;
begin
  select id into v_a1_id from public.cefr_levels where code = 'A1' limit 1;
  if v_a1_id is null then
    return; -- no A1 level seeded yet (e.g. a schema-only environment) -- nothing to attach this to.
  end if;

  insert into public.assessments (cefr_level_id, title, week_number, status, assessment_type, recommended_after_week)
  values (v_a1_id, 'Practice: Greetings & Introductions', 2, 'published', 'practice', 2)
  returning id into v_assessment_id;

  insert into public.assessment_questions
    (assessment_id, skill, prompt, prompt_en, content, correct_answer, max_score, grading_mode, rubric, sort_order)
  values
  (v_assessment_id, 'vocabulary', 'Wie sagt man "goodbye" (informal) auf Deutsch?',
    'How do you say "goodbye" (informal) in German?',
    jsonb_build_object('options', jsonb_build_array('Tschüss', 'Hallo', 'Bitte')),
    jsonb_build_object('index', 0), 2, 'auto', null, 1),

  (v_assessment_id, 'grammar', 'Komplettiere: Ich ___ Anna. (heißen)',
    'Complete: Ich ___ Anna. (the verb "to be called")',
    jsonb_build_object('sentence', 'Ich ___ Anna.'),
    jsonb_build_object('accepted', jsonb_build_array('heiße')), 2, 'auto', null, 2),

  (v_assessment_id, 'vocabulary', 'Was bedeutet "die Sprache"?',
    'What does "die Sprache" mean?',
    jsonb_build_object('options', jsonb_build_array('country', 'language', 'name')),
    jsonb_build_object('index', 1), 2, 'auto', null, 3),

  (v_assessment_id, 'grammar', 'Komplettiere: Ich ___ aus Bangladesch. (kommen)',
    'Complete: Ich ___ aus Bangladesch. (the verb "to come")',
    jsonb_build_object('sentence', 'Ich ___ aus Bangladesch.'),
    jsonb_build_object('accepted', jsonb_build_array('komme')), 2, 'auto', null, 4),

  (v_assessment_id, 'speaking', 'Sprich 20 Sekunden: Begrüße jemanden und sag, woher du kommst.',
    'Speak for 20 seconds: greet someone and say where you are from.',
    '{}'::jsonb, null, 10, 'self',
    'Includes a greeting, a name with "heißen", and an origin with "kommen aus".', 5);
end $$;
