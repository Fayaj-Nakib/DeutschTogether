-- Absolute-beginner foundation (continuation of the 2026-12-23 curriculum
-- review, Phase 2): the existing A1 course starts at "Greetings and
-- introductions" (week 1), which already assumes a learner can read
-- German letters, hear basic sounds, and count far enough to exchange a
-- phone number or an age -- none of which is ever actually taught. This
-- adds a "Unit 0" ahead of week 1, covering the German alphabet and
-- letter names, umlauts/ß and basic letter-to-sound patterns, numbers
-- 0-20, and first greetings/communication-repair phrases, plus a
-- diagnostic so a learner who already knows this can self-assess and
-- skip straight to week 1. Per this phase's own brief ("do not make
-- memorizing the entire alphabet a prerequisite to meaningful
-- communication"), each lesson pairs the new mechanical content with an
-- authentic communicative task (spelling your own name, giving your own
-- phone number, a real repair exchange) rather than teaching the
-- alphabet in isolation before any communication happens.
--
-- `modules.week_number` and `assessments.week_number` are both
-- constrained to `between 1 and 52`; this widens both to `between 0 and
-- 52` so Unit 0 can sort before week 1 using the same ordering column
-- every query already uses (`order("week_number")` in
-- src/lib/queries/curriculum.js and src/lib/planner.js) -- no frontend
-- change needed, and `getNextLessonId()`'s `week_number + 1` lookup
-- chains week 0 directly into week 1 without any special-casing.
--
-- Deliberately does NOT add new competency codes, prerequisite edges, or
-- grammar patterns: 00041/00044's acceptance counts (27 competencies, 21
-- prerequisites, 16 grammar patterns) are the documented, tested
-- baseline for the existing A1 redesign, and this phase's own
-- instructions ask to integrate with the *existing* competency system,
-- not extend it. Unit 0's evidence-bearing exercises are instead tagged
-- with the existing competencies they genuinely reinforce (SI1, SI7, SI8,
-- L2) -- spiral reinforcement of material week 1 and week-1-lesson-2
-- teach properly, not a duplicate first teaching of it. Retention (SRS)
-- and the daily planner need no special wiring either: both already
-- operate over whatever `vocabulary`/published lessons exist, with no
-- week-number assumption.
--
-- Additive and idempotent: every insert is guarded on the week-0 module
-- not already existing, so calling this more than once never duplicates
-- content.
--
-- Defined as a function, not a bare `do` block, for the same reason as
-- `apply_curriculum_transition()` (00041/00044): migrations apply before
-- `seed.sql` ever runs (see the "Applying migration .../ Seeding data
-- from supabase/seed.sql" ordering in `supabase db reset`'s own output),
-- so a bare top-level insert here would find no A1 course yet on a
-- fresh/local database and silently do nothing. `seed.sql` itself now
-- calls `select public.add_foundations_unit0();` as its very last
-- statement, once the course it needs already exists; the same call is
-- also the documented, by-hand step for bringing Unit 0 to an existing
-- (hosted) database, alongside `apply_curriculum_transition()` -- see
-- docs/DEPLOYMENT.md.

alter table public.modules drop constraint if exists modules_week_number_check;
alter table public.modules add constraint modules_week_number_check check (week_number between 0 and 52);

alter table public.assessments drop constraint if exists assessments_week_number_check;
alter table public.assessments add constraint assessments_week_number_check check (week_number between 0 and 52);

create or replace function public.add_foundations_unit0()
returns void
language plpgsql
security definer
set search_path = public
as $func$
declare
  v_a1_id uuid;
  v_lang_id uuid;
  v_course_id uuid;
  v_mod0 uuid;
  v_lesson uuid;
  v_assessment_id uuid;
begin
  select id into v_a1_id from public.cefr_levels where code = 'A1';
  select id into v_lang_id from public.languages where code = 'de';
  select id into v_course_id from public.courses where cefr_level_id = v_a1_id order by sort_order limit 1;

  if v_course_id is null then
    raise notice 'foundations_unit0: no A1 course exists yet -- nothing to add. seed.sql creates the course first, then calls this function.';
    return;
  end if;

  insert into public.modules (course_id, title, description, week_number, sort_order, status)
    select v_course_id, 'Unit 0: Before Week 1 -- German Basics',
      'The German alphabet and spelling, numbers 0-20, and first greetings and repair phrases -- for a complete beginner, or as a quick refresher. Includes a diagnostic to see if you can skip ahead.',
      0, 0, 'published'
    where not exists (select 1 from public.modules where course_id = v_course_id and week_number = 0)
    returning id into v_mod0;

  if v_mod0 is null then
    raise notice 'foundations_unit0: week 0 module already exists -- nothing to add.';
    return;
  end if;

  -- ===================================================================
  -- Diagnostic: self-assessment, not a gate -- a learner who scores well
  -- is told they can skip to week 1; one who does not is pointed at
  -- Unit 0's own lessons. Same assessment_type ('practice') and RLS as
  -- every other assessment -- no new access-control surface.
  -- ===================================================================
  insert into public.assessments (cefr_level_id, title, week_number, status, assessment_type, recommended_after_week)
  values (v_a1_id, 'Diagnostic: Do You Already Know the Basics?', 0, 'published', 'practice', 0)
  returning id into v_assessment_id;

  insert into public.assessment_questions (assessment_id, skill, prompt, prompt_en, content, correct_answer, max_score, grading_mode, rubric, sort_order)
  values
  (v_assessment_id, 'reading', 'Wie heißt der Buchstabe "ä" auf Deutsch?', 'What is the German name for the letter "ä"?',
    jsonb_build_object('options', jsonb_build_array('a-Umlaut', 'ah', 'doppel-a')), jsonb_build_object('index', 0), 2, 'auto', null, 1),
  (v_assessment_id, 'listening', 'Hör zu und schreib die Zahl: "siebzehn".', 'Listen and write the number: "siebzehn".',
    jsonb_build_object('sentence', '___', 'hint', 'siebzehn'), jsonb_build_object('accepted', jsonb_build_array('17')), 2, 'auto', null, 2),
  (v_assessment_id, 'vocabulary', 'Was bedeutet "Können Sie das bitte buchstabieren?"', 'What does "Können Sie das bitte buchstabieren?" mean?',
    jsonb_build_object('options', jsonb_build_array('Could you spell that, please?', 'Could you repeat that, please?', 'What time is it?')), jsonb_build_object('index', 0), 2, 'auto', null, 3),
  (v_assessment_id, 'grammar', 'Welches Wort passt NICHT zu den anderen? ("ß" ist wie...)', 'Which one is different? ("ß" sounds like...)',
    jsonb_build_object('options', jsonb_build_array('"ss" (scharfes S)', '"ts"', '"sh"')), jsonb_build_object('index', 0), 2, 'auto', null, 4),
  (v_assessment_id, 'speaking', 'Sprich 15 Sekunden: Buchstabiere deinen Namen und sag eine Zahl zwischen 0 und 20.', 'Speak for 15 seconds: spell your name and say a number between 0 and 20.',
    '{}'::jsonb, null, 10, 'self',
    'If you could do all of this comfortably and understood every question above, you can skip ahead to "Greetings and introductions" (week 1). If anything here was unfamiliar or difficult, work through Unit 0''s three short lessons first -- they take about 45 minutes in total and come back to the same material more slowly, paired with real conversation.', 5);

  -- ===================================================================
  -- Lesson 1: the alphabet, umlauts/ß, and spelling your own name --
  -- a genuinely communicative task (giving your name letter-by-letter is
  -- something every beginner actually needs, not an abstract drill).
  -- ===================================================================
  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod0, 'The German Alphabet and Spelling Your Name',
      'Learn the German alphabet''s letter names, the umlauts (ä, ö, ü) and ß, and how to spell your own name out loud.',
      array['vocabulary', 'pronunciation', 'listening', 'speaking'], 1, 'published', 18)
    returning id into v_lesson;

  insert into public.vocabulary (language_id, german_word, article, plural_form, english_meaning, example_sentence_de, example_sentence_en, cefr_level_id, lesson_id)
    values
    (v_lang_id, 'das Alphabet', 'das', null, 'the alphabet', 'Das deutsche Alphabet hat 26 Buchstaben, plus ä, ö, ü und ß.', 'The German alphabet has 26 letters, plus ä, ö, ü and ß.', v_a1_id, v_lesson),
    (v_lang_id, 'der Buchstabe', 'der', 'die Buchstaben', 'the letter', 'Wie viele Buchstaben hat dein Name?', 'How many letters does your name have?', v_a1_id, v_lesson),
    (v_lang_id, 'buchstabieren', null, null, 'to spell (out letter by letter)', 'Ich buchstabiere meinen Namen: F-A-Y-A-J.', 'I spell my name: F-A-Y-A-J.', v_a1_id, v_lesson),
    (v_lang_id, 'der Umlaut', 'der', 'die Umlaute', 'the umlaut (ä, ö, ü)', 'ä, ö und ü sind Umlaute.', 'ä, ö and ü are umlauts.', v_a1_id, v_lesson),
    (v_lang_id, 'das scharfe S (ß)', 'das', null, 'the "sharp s" (ß) -- sounds like "ss"', 'Straße wird mit einem scharfen S geschrieben.', '"Straße" is written with a sharp S.', v_a1_id, v_lesson),
    (v_lang_id, 'ich heiße', null, null, '"my name is" (letter-by-letter: see worked example)', 'Ich heiße Anna: A-N-N-A.', 'My name is Anna: A-N-N-A.', v_a1_id, v_lesson);

  insert into public.exercises (lesson_id, skill, type, stage, prompt, prompt_en, content, correct_answer, explanation, points, sort_order, status)
  values
  (v_lesson, 'pronunciation', 'explanation', 'teach', 'The German alphabet, umlauts and ß', null,
    jsonb_build_object(
      'body', 'German uses the same 26 letters as English, said differently: a (ah), b (beh), c (tseh), d (deh), e (eh), f (eff), g (geh), h (hah), i (ee), j (yot), k (kah), l (ell), m (emm), n (enn), o (oh), p (peh), q (koo), r (airr), s (ess), t (teh), u (oo), v (fow), w (veh), x (icks), y (üpsilon), z (tsett). Four extra letters have no English equivalent: ä, ö and ü (umlauts -- said with rounded or fronted lips) and ß (a single letter that sounds exactly like "ss", used after a long vowel: "Straße", "groß"). "buchstabieren" means to spell something out, one letter at a time -- the single most useful word in this lesson for giving your name, email, or street address to someone in German.',
      'examples', jsonb_build_array(
        jsonb_build_object('de', 'W wird "weh" ausgesprochen, nicht "dabbel-u".', 'en', '"W" is said "veh", not like the English "double-u" -- a common first mix-up.'),
        jsonb_build_object('de', 'Ich heiße Müller: M-Ü-doppel-L-E-R.', 'en', 'My name is Müller: M-Ü-double-L-E-R. ("doppel-" + letter name is how Germans say a doubled letter.)'),
        jsonb_build_object('de', 'Straße, groß, weiß', 'en', '"ß" after a long vowel sound, always said like "ss": street, big, white.')
      )
    ), null, null, 0, 1, 'published'),

  (v_lesson, 'speaking', 'explanation', 'demonstrate', 'Worked example: spelling your name at a reception desk', null,
    jsonb_build_object(
      'worked_example', E'Empfang: Guten Tag! Wie heißen Sie, bitte?\nGast: Ich heiße Schäfer.\nEmpfang: Können Sie das bitte buchstabieren?\nGast: Ja, natürlich: S-C-H-Ä-F-E-R.\nEmpfang: S-C-H, Ä wie Umlaut, F-E-R. Vielen Dank!',
      'notes', jsonb_build_array(
        'The receptionist asks "Können Sie das bitte buchstabieren?" -- exactly the phrase from Unit 0''s diagnostic and week 1''s repair lesson -- the moment spelling actually comes up in real life.',
        'The guest says "Ä wie Umlaut" is implied, not stated -- in practice Germans often just say the umlaut letter itself ("Ä") and trust it is understood, since there is no separate "name" for it beyond the letter.',
        'This is a real, common exchange -- hotels, doctor''s offices, and phone calls with any company all start this way.'
      )
    ), null, null, 0, 2, 'published'),

  (v_lesson, 'vocabulary', 'flashcard_set', 'teach', 'Review the alphabet and spelling vocabulary', null,
    jsonb_build_object('vocabulary_ids', (select jsonb_agg(id) from public.vocabulary where lesson_id = v_lesson)),
    null, null, 5, 3, 'published'),

  (v_lesson, 'reading', 'multiple_choice', 'guided_practice', 'Welcher Buchstabe hat KEINE Entsprechung im Englischen Alphabet?', 'Which letter has NO equivalent in the English alphabet?',
    jsonb_build_object('question', 'Welcher Buchstabe hat KEINE Entsprechung im Englischen Alphabet?', 'options', jsonb_build_array('ß', 'k', 'y')),
    jsonb_build_object('index', 0),
    '"ß" (scharfes S) exists only in German -- "k" and "y" exist in both alphabets, even if pronounced slightly differently.', 10, 4, 'published'),

  (v_lesson, 'grammar', 'fill_blank', 'guided_practice', 'Das Wort "Straße" wird mit einem ___ geschrieben.', 'The word "Straße" is written with a ___.',
    jsonb_build_object('sentence', 'Das Wort "Straße" wird mit einem ___ geschrieben.', 'hint', 'scharfen S'),
    jsonb_build_object('accepted', jsonb_build_array('scharfen S', 'scharfes S', 'ß')),
    '"ß" is called "scharfes S" (sharp S) and always sounds like "ss".', 10, 5, 'published'),

  (v_lesson, 'pronunciation', 'listening_comprehension', 'independent_practice', 'Hör zu: Welcher Umlaut ist das?', 'Listen: which umlaut is this?',
    jsonb_build_object(
      'transcript', 'ü',
      'ttsLang', 'de-DE',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Welchen Laut hast du gehört?', 'options', jsonb_build_array('ä', 'ö', 'ü'), 'answerIndex', 2)
      )
    ), null, 'A genuine minimal-contrast drill between the three umlauts -- rounded-lip "ü" has no English equivalent and is frequently confused with "ö" by beginners.', 10, 6, 'published'),

  (v_lesson, 'listening', 'listening_comprehension', 'independent_practice', 'Hör zu und beantworte die Frage.', 'Listen and answer the question.',
    jsonb_build_object(
      'transcript', 'Guten Tag! Ich heiße Keller. K-E-double L-E-R.',
      'ttsLang', 'de-DE',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Wie schreibt man den Namen?', 'options', jsonb_build_array('Keler', 'Keller', 'Köller'), 'answerIndex', 1)
      )
    ), null, null, 10, 7, 'published'),

  (v_lesson, 'speaking', 'speaking_prompt', 'assessment', 'Buchstabiere deinen eigenen Namen.', 'Spell your own name out loud.',
    jsonb_build_object(
      'instructions', 'Say "Ich heiße ..." with your own name, then spell it out loud, one letter at a time, using the German letter names from this lesson. If your name has a sound German does not have, say it the way a German speaker would come closest to hearing it.',
      'modelDialogue', E'Ich heiße Fayaj: F-A-Y-A-J.',
      'modelDialogueEn', E'My name is Fayaj: F-A-Y-A-J.',
      'rubric', jsonb_build_array('States "Ich heiße ..." before spelling', 'Uses German letter names, not English ones', 'Spells every letter of the name without skipping any', 'Attempts a doubled-letter construction ("doppel-...") if the name has one')
    ), null, 'Self-assessment only: browser speech recognition is not a validated pronunciation grader in this app.', 15, 8, 'published');

  insert into public.curriculum_resources (lesson_id, title, url, provider, description, resource_type) values
  (v_lesson, 'Nicos Weg A1 - Das Alphabet', 'https://learngerman.dw.com/de/nicos-weg/c-36519697', 'DW Nicos Weg', 'Free beginner course episode covering the German alphabet.', 'video'),
  (v_lesson, 'Goethe-Institut A1 start German course overview', 'https://www.goethe.de/en/spr/kur/stu.html', 'Goethe-Institut', 'Official course and exam information for A1.', 'external_link');

  -- ===================================================================
  -- Lesson 2: numbers 0-20, paired with the genuinely communicative task
  -- of exchanging a phone number -- not counting in isolation.
  -- ===================================================================
  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod0, 'Numbers 0-20 and Your Phone Number',
      'Learn to count from 0 to 20 and use numbers to give a phone number or age.',
      array['vocabulary', 'listening', 'speaking'], 2, 'published', 15)
    returning id into v_lesson;

  insert into public.vocabulary (language_id, german_word, article, plural_form, english_meaning, example_sentence_de, example_sentence_en, cefr_level_id, lesson_id)
    values
    (v_lang_id, 'null', null, null, 'zero', 'Meine Hausnummer ist null-fünf.', 'My house number is zero-five.', v_a1_id, v_lesson),
    (v_lang_id, 'eins, zwei, drei', null, null, 'one, two, three', 'Eins, zwei, drei -- fertig!', 'One, two, three -- ready!', v_a1_id, v_lesson),
    (v_lang_id, 'vier, fünf, sechs', null, null, 'four, five, six', 'Ich habe vier Geschwister.', 'I have four siblings.', v_a1_id, v_lesson),
    (v_lang_id, 'sieben, acht, neun, zehn', null, null, 'seven, eight, nine, ten', 'Der Kurs beginnt um zehn Uhr.', 'The course starts at ten o''clock.', v_a1_id, v_lesson),
    (v_lang_id, 'elf bis zwanzig', null, null, 'eleven to twenty (elf, zwölf, dreizehn ... zwanzig)', 'Ich bin einundzwanzig -- nein, zwanzig Jahre alt!', 'I am twenty-one -- no, twenty years old!', v_a1_id, v_lesson),
    (v_lang_id, 'die Telefonnummer', 'die', 'die Telefonnummern', 'the phone number', 'Wie ist deine Telefonnummer?', 'What is your phone number?', v_a1_id, v_lesson);

  insert into public.exercises (lesson_id, skill, type, stage, prompt, prompt_en, content, correct_answer, explanation, points, sort_order, status)
  values
  (v_lesson, 'vocabulary', 'explanation', 'teach', 'Counting 0-20 in German', null,
    jsonb_build_object(
      'body', '0-12 are each their own word: null, eins, zwei, drei, vier, fünf, sechs, sieben, acht, neun, zehn, elf, zwölf. From 13 to 19, add "-zehn" to the single digit (drei + zehn = dreizehn; sechzehn and siebzehn drop a letter for easier pronunciation). 20 is "zwanzig". A German phone number is normally read digit by digit, not as a date-like number ("null-eins-fünf" rather than "fifteen"), which is the opposite of how many English speakers read numbers aloud.',
      'examples', jsonb_build_array(
        jsonb_build_object('de', 'dreizehn, vierzehn, fünfzehn', 'en', '13, 14, 15 -- digit + "-zehn", with "fünfzehn" keeping the full word.'),
        jsonb_build_object('de', 'sechzehn, siebzehn', 'en', '16, 17 -- "sechs" and "sieben" each drop a letter before "-zehn".'),
        jsonb_build_object('de', 'Meine Nummer ist null-sieben-eins ...', 'en', 'My number is zero-seven-one ... -- phone numbers are read one digit at a time.')
      )
    ), null, null, 0, 1, 'published'),

  (v_lesson, 'speaking', 'explanation', 'demonstrate', 'Worked example: exchanging phone numbers', null,
    jsonb_build_object(
      'worked_example', E'Lena: Wie ist deine Telefonnummer?\nOmar: Null-eins-sieben-sechs, zwei-drei-vier, fünf-sechs-sieben.\nLena: Kannst du das bitte wiederholen? Langsamer, bitte.\nOmar: Null. Eins. Sieben. Sechs. Zwei. Drei. Vier. Fünf. Sechs. Sieben.\nLena: Danke, jetzt habe ich es.',
      'notes', jsonb_build_array(
        'Omar reads his number digit by digit, not grouped as larger numbers -- the normal German convention.',
        'Lena uses "Kannst du das bitte wiederholen? Langsamer, bitte." -- the repair phrases from Unit 0''s third lesson -- exactly when a fast string of numbers is genuinely hard to catch the first time.',
        'This mirrors a real situation: exchanging numbers at the end of meeting someone new.'
      )
    ), null, null, 0, 2, 'published'),

  (v_lesson, 'vocabulary', 'flashcard_set', 'teach', 'Review numbers 0-20', null,
    jsonb_build_object('vocabulary_ids', (select jsonb_agg(id) from public.vocabulary where lesson_id = v_lesson)),
    null, null, 5, 3, 'published'),

  (v_lesson, 'vocabulary', 'multiple_choice', 'guided_practice', 'Wie sagt man "17" auf Deutsch?', 'How do you say "17" in German?',
    jsonb_build_object('question', 'Wie sagt man "17" auf Deutsch?', 'options', jsonb_build_array('siebzehn', 'siebenzehn', 'siebzig')),
    jsonb_build_object('index', 0),
    '"siebzehn" drops the final "en" from "sieben" before adding "-zehn" -- "siebzig" means seventy, a common mix-up.', 10, 4, 'published'),

  (v_lesson, 'grammar', 'fill_blank', 'guided_practice', 'Komplettiere: 6 = ___', 'Complete: 6 = ___',
    jsonb_build_object('sentence', '6 = ___', 'hint', 'sechs'), jsonb_build_object('accepted', jsonb_build_array('sechs')),
    '"sechs" (6) -- note it also drops a letter in "sechzehn" (16) and "sechzig" (60).', 10, 5, 'published'),

  (v_lesson, 'listening', 'listening_comprehension', 'independent_practice', 'Hör zu und schreib die Nummer.', 'Listen and write the number.',
    jsonb_build_object(
      'transcript', 'vierzehn',
      'ttsLang', 'de-DE',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Welche Zahl hast du gehört?', 'options', jsonb_build_array('4', '14', '40'), 'answerIndex', 1)
      )
    ), null, null, 10, 6, 'published'),

  (v_lesson, 'speaking', 'speaking_prompt', 'assessment', 'Sag deine Telefonnummer oder dein Alter auf Deutsch.', 'Say your phone number or your age in German.',
    jsonb_build_object(
      'instructions', 'Say either your phone number (digit by digit) or your age, in German, clearly enough that a partner (or this app) could write it down correctly.',
      'modelDialogue', E'Meine Telefonnummer ist null-eins-sieben, zwei-drei-vier, fünf-sechs-sieben.',
      'modelDialogueEn', E'My phone number is zero-one-seven, two-three-four, five-six-seven.',
      'rubric', jsonb_build_array('Says each digit clearly and separately if giving a phone number', 'Correct number word for age or each digit', 'Natural pace -- not rushed past the point of being understandable')
    ), null, 'Self-assessment only: browser speech recognition is not a validated pronunciation grader in this app.', 10, 7, 'published');

  -- ===================================================================
  -- Lesson 3: first greetings and the three most useful repair phrases --
  -- the earliest possible introduction to SI7, so a learner has a repair
  -- strategy from their very first day, reinforced more fully in week 1.
  -- ===================================================================
  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod0, 'First Greetings and "I Don''t Understand"',
      'Learn to say hello and goodbye, and the three phrases that matter most on day one: "Wie bitte?", "Ich verstehe das nicht," and "Langsamer, bitte."',
      array['vocabulary', 'listening', 'speaking'], 3, 'published', 14)
    returning id into v_lesson;

  insert into public.vocabulary (language_id, german_word, article, plural_form, english_meaning, example_sentence_de, example_sentence_en, cefr_level_id, lesson_id)
    values
    (v_lang_id, 'Hallo / Tschüss', null, null, 'hello / bye (informal, any time of day)', 'Hallo! ... Tschüss, bis bald!', 'Hello! ... Bye, see you soon!', v_a1_id, v_lesson),
    (v_lang_id, 'Guten Tag / Auf Wiedersehen', null, null, 'good day / goodbye (formal)', 'Guten Tag! ... Auf Wiedersehen!', 'Good day! ... Goodbye!', v_a1_id, v_lesson),
    (v_lang_id, 'Wie bitte?', null, null, 'pardon? / excuse me?', 'Wie bitte? Noch einmal, bitte.', 'Pardon? Once more, please.', v_a1_id, v_lesson),
    (v_lang_id, 'Ich verstehe das nicht.', null, null, 'I don''t understand that.', 'Entschuldigung, ich verstehe das nicht.', 'Sorry, I don''t understand that.', v_a1_id, v_lesson),
    (v_lang_id, 'Langsamer, bitte.', null, null, 'slower, please.', 'Langsamer, bitte -- ich lerne noch Deutsch.', 'Slower, please -- I''m still learning German.', v_a1_id, v_lesson);

  insert into public.exercises (lesson_id, skill, type, stage, prompt, prompt_en, content, correct_answer, explanation, points, sort_order, status)
  values
  (v_lesson, 'speaking', 'explanation', 'teach', 'Your first three survival phrases', null,
    jsonb_build_object(
      'body', 'You do not need to understand everything to start a conversation -- you need a way to ask for help when you don''t. "Wie bitte?" means "pardon?" and works any time you missed something entirely. "Ich verstehe das nicht" says you heard the words but not the meaning. "Langsamer, bitte" asks someone to slow down. Combined with a greeting ("Hallo"/"Guten Tag" to open, "Tschüss"/"Auf Wiedersehen" to close), these five phrases alone let you start, survive, and politely end a conversation in German from day one -- everything else in this course builds on top of that.',
      'examples', jsonb_build_array(
        jsonb_build_object('de', 'Hallo! Wie bitte? Langsamer, bitte. ... Ah, danke! Tschüss!', 'en', 'Hello! Pardon? Slower, please. ... Ah, thanks! Bye!'),
        jsonb_build_object('de', 'Guten Tag, ich verstehe das nicht. Können Sie das wiederholen?', 'en', 'Good day, I don''t understand that. Could you repeat that? (formal, previews week 1''s fuller repair lesson)')
      )
    ), null, null, 0, 1, 'published'),

  (v_lesson, 'listening', 'explanation', 'demonstrate', 'Worked example: a short, survivable first exchange', null,
    jsonb_build_object(
      'worked_example', E'Verkäuferin: Guten Tag! Kann ich Ihnen helfen?\nKunde: Wie bitte? Ich verstehe das nicht.\nVerkäuferin: Kann ich Ihnen helfen?\nKunde: Ah, ja! Langsamer, bitte -- ich lerne noch Deutsch.\nVerkäuferin: Kein Problem. Kann. Ich. Ihnen. Helfen?\nKunde: Ja, danke. Auf Wiedersehen!',
      'notes', jsonb_build_array(
        'The customer never pretends to understand -- they use "Wie bitte?" immediately, then "Ich verstehe das nicht" to be specific about what kind of trouble they are having.',
        'The shop assistant responds by slowing down, not by switching to English -- a realistic, common outcome of asking politely.',
        'The exchange ends naturally with a formal goodbye, even though almost nothing but repair phrases were used -- proof a beginner can hold a short, real conversation on day one.'
      )
    ), null, null, 0, 2, 'published'),

  (v_lesson, 'vocabulary', 'flashcard_set', 'teach', 'Review greetings and repair phrases', null,
    jsonb_build_object('vocabulary_ids', (select jsonb_agg(id) from public.vocabulary where lesson_id = v_lesson)),
    null, null, 5, 3, 'published'),

  (v_lesson, 'speaking', 'multiple_choice', 'guided_practice', 'Du hast nichts verstanden. Was sagst du?', 'You didn''t understand anything at all. What do you say?',
    jsonb_build_object('question', 'Du hast nichts verstanden. Was sagst du?', 'options', jsonb_build_array('Wie bitte?', 'Auf Wiedersehen!', 'Guten Appetit!')),
    jsonb_build_object('index', 0),
    '"Wie bitte?" is the all-purpose "pardon?" for when you caught nothing at all.', 10, 4, 'published'),

  (v_lesson, 'grammar', 'sentence_order', 'guided_practice', 'Bring die Wörter in die richtige Reihenfolge.', 'Put the words in the correct order.',
    jsonb_build_object('words', jsonb_build_array('Langsamer,', 'bitte.')),
    jsonb_build_object('sentence', 'Langsamer, bitte.'),
    'A short, two-word request -- one of the most useful phrases in this entire course.', 10, 5, 'published'),

  (v_lesson, 'listening', 'listening_comprehension', 'independent_practice', 'Hör zu und beantworte die Frage.', 'Listen and answer the question.',
    jsonb_build_object(
      'transcript', 'Guten Tag! Wie bitte? Ich verstehe das nicht. Können Sie langsamer sprechen?',
      'ttsLang', 'de-DE',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Was möchte die Person?', 'options', jsonb_build_array('dass es langsamer gesagt wird', 'die Rechnung', 'einen neuen Termin'), 'answerIndex', 0)
      )
    ), null, null, 10, 6, 'published'),

  (v_lesson, 'speaking', 'speaking_prompt', 'assessment', 'Rollenspiel: Begrüße jemanden und benutze eine Reparaturphrase.', 'Roleplay: greet someone and use a repair phrase.',
    jsonb_build_object(
      'instructions', 'With a partner (or alone, speaking aloud): greet each other, have one person say something too fast or quiet to catch, and have the other use at least one repair phrase from this lesson before the conversation ends with a goodbye.',
      'modelDialogue', E'A: Hallo!\nB: Hallo! Wie bitte? Langsamer, bitte.\nA: Hallo, wie geht es dir?\nB: Ah, gut, danke! Tschüss!',
      'modelDialogueEn', E'A: Hello!\nB: Hello! Pardon? Slower, please.\nA: Hello, how are you?\nB: Ah, good, thanks! Bye!',
      'rubric', jsonb_build_array('Opens with a real greeting', 'Uses at least one genuine repair phrase from this lesson', 'Closes with a real goodbye', 'Natural pronunciation of "ch" in "ich"/"sprechen"')
    ), null, 'Self-assessment only: browser speech recognition is not a validated pronunciation grader in this app.', 15, 7, 'published');

  -- ===================================================================
  -- Spiral reinforcement only (existing competencies, no new codes/
  -- edges): tag each Unit 0 lesson's own evidence-bearing exercises with
  -- the specific existing competency it genuinely previews -- lesson 1
  -- (spelling) previews SI7's own "buchstabieren" strand, lesson 2
  -- (numbers) previews L2, lesson 3 (greetings + repair) previews SI1
  -- and SI7 -- not a blanket tag across all three lessons alike.
  -- ===================================================================
  insert into public.exercise_competencies (exercise_id, competency_id, is_primary)
  select distinct e.id, c.id, false
  from public.lessons l
  join public.exercises e on e.lesson_id = l.id and e.type not in ('explanation', 'flashcard_set')
  join (values (1, 'SI7'), (2, 'L2'), (3, 'SI1'), (3, 'SI7')) as lc(lesson_sort, code) on lc.lesson_sort = l.sort_order
  join public.competencies c on c.code = lc.code
  where l.module_id = v_mod0
  on conflict (exercise_id, competency_id) do nothing;

  raise notice 'foundations_unit0: Unit 0 added for course %.', v_course_id;
end;
$func$;

-- Same restriction, and for the same reason, as `apply_curriculum_
-- transition()` (00041/00042/00044): the only intended callers are
-- `seed.sql` and a human running this by hand against an existing
-- database, never application code or the Data API in any role.
revoke execute on function public.add_foundations_unit0() from public, anon, authenticated, service_role;
