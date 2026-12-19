-- DeutschTogether seed data: the 16-week A1 roadmap, with fully usable
-- original content for weeks 1-6 and clearly "planned" placeholders for
-- weeks 7-16 (per PRD section 6). All text here is original; external
-- providers are only linked, never scraped or reproduced (section 12).
--
-- Exercise content/correct_answer JSON conventions are documented in
-- docs/CURRICULUM.md. Summary:
--   multiple_choice:  content {question, options[]}            answer {index}
--   fill_blank:       content {sentence, hint}                  answer {accepted[]}  (case-insensitive)
--   sentence_order:   content {words[] in correct order}        answer {sentence}    (joined with spaces)
--   reading/listening_comprehension: content {passage|transcript, questions:[{q, options[], answerIndex}]} answer null
--   writing_prompt / speaking_prompt: content {instructions, referenceAnswer|modelDialogue, rubric[]} answer null
--   flashcard_set:    content {vocabulary_ids[]}                 answer null

do $$
declare
  v_lang_id uuid;
  v_a1_id uuid; v_a2_id uuid; v_b1_id uuid; v_b2_id uuid;
  v_course_id uuid;
  v_mod1 uuid; v_mod2 uuid; v_mod3 uuid; v_mod4 uuid;
  v_mod uuid;
  v_lesson uuid;
  v_ex uuid;
  v_ex2 uuid;
  v_voc1 uuid; v_voc2 uuid; v_voc3 uuid; v_voc4 uuid; v_voc5 uuid;
  v_week_titles text[] := array[
    'Greetings and introductions',
    'Countries and languages',
    'Numbers and personal information',
    'Food, drinks and ordering',
    'Shopping and prices',
    'Daily routines and time',
    'Directions and city navigation',
    'Public transportation',
    'Family and social communication',
    'Housing and accommodation',
    'Appointments',
    'Everyday needs and health-related vocabulary',
    'Education and professions',
    'Employment communication',
    'Past experiences',
    'Revision and assessment'
  ];
  i int;
begin
  -- -------------------------------------------------------------------
  -- Language + CEFR levels
  -- -------------------------------------------------------------------
  insert into public.languages (code, name) values ('de', 'German')
    on conflict (code) do update set name = excluded.name
    returning id into v_lang_id;

  insert into public.cefr_levels (language_id, code, title, sort_order)
    values (v_lang_id, 'A1', 'A1 - Breakthrough', 1)
    on conflict (language_id, code) do update set title = excluded.title
    returning id into v_a1_id;
  insert into public.cefr_levels (language_id, code, title, sort_order)
    values (v_lang_id, 'A2', 'A2 - Waystage', 2)
    on conflict (language_id, code) do update set title = excluded.title
    returning id into v_a2_id;
  insert into public.cefr_levels (language_id, code, title, sort_order)
    values (v_lang_id, 'B1', 'B1 - Threshold', 3)
    on conflict (language_id, code) do update set title = excluded.title
    returning id into v_b1_id;
  insert into public.cefr_levels (language_id, code, title, sort_order)
    values (v_lang_id, 'B2', 'B2 - Vantage', 4)
    on conflict (language_id, code) do update set title = excluded.title
    returning id into v_b2_id;

  -- -------------------------------------------------------------------
  -- Idempotency guard: everything below this point (the course, its 16
  -- modules, every lesson/exercise/vocabulary/resource/assessment row)
  -- has no natural unique key to put an `on conflict` on -- unlike
  -- languages/cefr_levels above, which are genuinely safe to re-run.
  -- Re-running this file a second time against a database that already
  -- has this course (e.g. re-running `db push --include-seed --remote`
  -- after adding a later week, or a GitHub-integration redeploy that
  -- happens to touch seed.sql) would otherwise insert a second, fully
  -- duplicate course + modules + lessons + exercises + vocabulary +
  -- resources + assessments every single time, rather than being a
  -- harmless no-op. Checking once here, before any of that is created,
  -- makes the whole file safe to run more than once.
  if exists (
    select 1 from public.courses
    where cefr_level_id = v_a1_id and title = 'A1 Foundations - 16-Week Plan'
  ) then
    raise notice 'Seed already applied: "A1 Foundations - 16-Week Plan" exists for A1 -- skipping curriculum/vocabulary/exercise/assessment seeding to avoid duplicating it. Language and CEFR level rows above were still safely upserted.';
    return;
  end if;

  -- -------------------------------------------------------------------
  -- Course + 16 weekly modules (structural roadmap). This curriculum is
  -- original planning content, not an official CEFR certification path.
  -- -------------------------------------------------------------------
  insert into public.courses (cefr_level_id, title, description, sort_order, status)
    values (v_a1_id, 'A1 Foundations - 16-Week Plan',
      'A 16-week original study plan covering practical A1 German for everyday communication. Completing it is a planning milestone, not an official CEFR certificate.',
      1, 'published')
    returning id into v_course_id;

  for i in 1..16 loop
    insert into public.modules (course_id, title, description, week_number, sort_order, status)
    values (
      v_course_id,
      format('Week %s: %s', i, v_week_titles[i]),
      format('Week %s of the A1 plan: %s.', i, v_week_titles[i]),
      i, i,
      case when i <= 6 then 'published' else 'planned' end
    );
  end loop;

  -- =====================================================================
  -- WEEK 1: Greetings and introductions
  -- =====================================================================
  select id into v_mod1 from public.modules where course_id = v_course_id and week_number = 1;

  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod1, 'Saying hello and introducing yourself',
      'Learn to greet people, introduce yourself, and ask how someone is doing, using "sein" and basic courtesy phrases.',
      array['vocabulary','grammar','reading','listening','writing','speaking','pronunciation'], 1, 'published', 35)
    returning id into v_lesson;

  insert into public.vocabulary (language_id, german_word, article, plural_form, english_meaning, example_sentence_de, example_sentence_en, cefr_level_id, lesson_id)
    values
    (v_lang_id, 'Hallo', null, null, 'hello', 'Hallo, ich heiße Anna.', 'Hello, my name is Anna.', v_a1_id, v_lesson),
    (v_lang_id, 'Guten Morgen', null, null, 'good morning', 'Guten Morgen, Herr Schmidt!', 'Good morning, Mr. Schmidt!', v_a1_id, v_lesson),
    (v_lang_id, 'Guten Tag', null, null, 'good day / hello (formal)', 'Guten Tag, wie geht es Ihnen?', 'Good day, how are you (formal)?', v_a1_id, v_lesson),
    (v_lang_id, 'Guten Abend', null, null, 'good evening', 'Guten Abend! Schön, Sie zu sehen.', 'Good evening! Nice to see you.', v_a1_id, v_lesson),
    (v_lang_id, 'Tschüss', null, null, 'bye (informal)', 'Tschüss, bis morgen!', 'Bye, see you tomorrow!', v_a1_id, v_lesson),
    (v_lang_id, 'Auf Wiedersehen', null, null, 'goodbye (formal)', 'Auf Wiedersehen, Frau Keller.', 'Goodbye, Mrs. Keller.', v_a1_id, v_lesson),
    (v_lang_id, 'heißen', null, null, 'to be called', 'Ich heiße Fayaj.', 'My name is Fayaj.', v_a1_id, v_lesson),
    (v_lang_id, 'der Name', null, 'die Namen', 'name', 'Wie ist dein Name?', 'What is your name?', v_a1_id, v_lesson),
    (v_lang_id, 'danke', null, null, 'thank you', 'Danke für deine Hilfe.', 'Thanks for your help.', v_a1_id, v_lesson),
    (v_lang_id, 'bitte', null, null, 'please / you''re welcome', 'Bitte schön!', 'You''re welcome!', v_a1_id, v_lesson),
    (v_lang_id, 'die Entschuldigung', null, 'die Entschuldigungen', 'excuse me / sorry', 'Entschuldigung, wie spät ist es?', 'Excuse me, what time is it?', v_a1_id, v_lesson),
    (v_lang_id, 'ja', null, null, 'yes', 'Ja, das stimmt.', 'Yes, that is right.', v_a1_id, v_lesson),
    (v_lang_id, 'nein', null, null, 'no', 'Nein, ich heiße nicht Ben.', 'No, my name is not Ben.', v_a1_id, v_lesson);

  insert into public.exercises (lesson_id, skill, type, stage, prompt, prompt_en, content, correct_answer, explanation, points, sort_order, status)
  values
  (v_lesson, 'grammar', 'explanation', 'teach', 'Grammar focus: "heißen" vs. "sein", and greetings by time of day', null,
    jsonb_build_object(
      'body', 'German has two different verbs where English just uses "to be" for introductions: "heißen" (to be called) gives a name, and "sein" (to be) describes a state, like how someone is doing. Asking for a name uses "Wie heißt du?", never a form of "sein". Greetings also change by time of day: Guten Morgen (morning), Guten Tag (midday/afternoon), Guten Abend (evening). "Hallo" and "Tschüss" work informally at any time.',
      'examples', jsonb_build_array(
        jsonb_build_object('de', 'Ich heiße Anna.', 'en', 'My name is Anna. ("heißen" gives a name)'),
        jsonb_build_object('de', 'Wie geht es dir?', 'en', 'How are you? (informal -- a set phrase, not "Wie bist du?")'),
        jsonb_build_object('de', 'Guten Morgen! / Guten Tag! / Guten Abend!', 'en', 'Good morning! / Good day! / Good evening! -- greeting changes with the time of day')
      )
    ), null, null, 0, 1, 'published'),

  (v_lesson, 'reading', 'explanation', 'demonstrate', 'Worked example: a real greeting exchange', null,
    jsonb_build_object(
      'worked_example', E'Anna: Hallo! Ich heiße Anna. Wie heißt du?\nBen: Hallo Anna, ich heiße Ben. Wie geht es dir?\nAnna: Mir geht es gut, danke! Und dir?\nBen: Auch gut, danke. Bis später!\nAnna: Tschüss, Ben!',
      'notes', jsonb_build_array(
        'Anna opens with the informal "Hallo!" then gives her name with "heiße", not a form of "sein".',
        'Ben asks "Wie geht es dir?" -- "dir" marks this as the informal version, used between people on first-name terms.',
        'They close with "Tschüss", the informal goodbye -- "Auf Wiedersehen" would be used in a more formal context instead.'
      )
    ), null, null, 0, 2, 'published'),

  (v_lesson, 'vocabulary', 'flashcard_set', 'teach', 'Review today''s greeting vocabulary', null,
    jsonb_build_object('vocabulary_ids', (select jsonb_agg(id) from public.vocabulary where lesson_id = v_lesson)),
    null, null, 5, 3, 'published'),

  (v_lesson, 'grammar', 'multiple_choice', 'guided_practice', 'Wie sagt man "Hello" (informal) auf Deutsch?', 'How do you say "Hello" (informal) in German?',
    jsonb_build_object('question', 'Wie sagt man "Hello" (informal) auf Deutsch?', 'options', jsonb_build_array('Hallo', 'Tschüss', 'Danke', 'Bitte')),
    jsonb_build_object('index', 0),
    '"Hallo" is the everyday informal greeting, usable any time of day.', 10, 4, 'published'),

  (v_lesson, 'grammar', 'fill_blank', 'guided_practice', 'Komplettiere: Ich ___ Anna.', 'Complete the sentence: Ich ___ Anna. (the verb that gives a name)',
    jsonb_build_object('sentence', 'Ich ___ Anna.', 'hint', 'heißen'),
    jsonb_build_object('accepted', jsonb_build_array('heiße', 'heisse')),
    '"heißen" (to be called) conjugates as: ich heiße, du heißt, er/sie/es heißt.', 10, 5, 'published'),

  (v_lesson, 'grammar', 'fill_blank', 'guided_practice', 'Komplettiere: Wie ___ dein Name? (sein)', 'Complete the sentence: Wie ___ dein Name? (the verb "to be")',
    jsonb_build_object('sentence', 'Wie ___ dein Name?', 'hint', 'sein'),
    jsonb_build_object('accepted', jsonb_build_array('ist')),
    '"sein" (to be): ich bin, du bist, er/sie/es ist, wir sind, ihr seid, sie/Sie sind. Note: "Wie ist dein Name?" asks for a name; to ask how someone is doing, German uses "Wie geht es dir?" (informal) or "Wie geht es Ihnen?" (formal) -- not a form of "sein" directly with "du".', 10, 6, 'published'),

  (v_lesson, 'grammar', 'sentence_order', 'guided_practice', 'Bring die Wörter in die richtige Reihenfolge.', 'Put the words in the correct order.',
    jsonb_build_object('words', jsonb_build_array('Guten', 'Tag,', 'wie', 'geht', 'es', 'Ihnen?')),
    jsonb_build_object('sentence', 'Guten Tag, wie geht es Ihnen?'),
    'This is the formal way to ask "how are you".', 10, 7, 'published'),

  (v_lesson, 'reading', 'reading_comprehension', 'independent_practice', 'Lies den Dialog und beantworte die Fragen.', 'Read the dialogue and answer the questions.',
    jsonb_build_object(
      'passage', E'Anna: Hallo! Ich heiße Anna. Wie heißt du?\nBen: Hallo Anna, ich heiße Ben. Wie geht es dir?\nAnna: Mir geht es gut, danke! Und dir?\nBen: Auch gut, danke. Bis später!\nAnna: Tschüss, Ben!',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Wie heißt die erste Person?', 'options', jsonb_build_array('Anna', 'Ben', 'Lena', 'Tom'), 'answerIndex', 0),
        jsonb_build_object('q', 'Wie geht es Anna?', 'options', jsonb_build_array('schlecht', 'gut', 'müde', 'krank'), 'answerIndex', 1),
        jsonb_build_object('q', 'Wie verabschieden sie sich?', 'options', jsonb_build_array('Guten Morgen', 'Auf Wiedersehen', 'Tschüss', 'Guten Abend'), 'answerIndex', 2)
      )
    ), null, null, 15, 8, 'published'),

  (v_lesson, 'listening', 'listening_comprehension', 'independent_practice', 'Hör dir den Text an (Text-zu-Sprache) und beantworte die Fragen.', 'Listen to the text (text-to-speech) and answer the questions.',
    jsonb_build_object(
      'transcript', 'Guten Tag! Ich heiße Markus. Ich komme aus Deutschland. Wie heißt du? Wie geht es dir heute?',
      'ttsLang', 'de-DE',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Wie heißt der Sprecher?', 'options', jsonb_build_array('Markus', 'Ben', 'Anna'), 'answerIndex', 0),
        jsonb_build_object('q', 'Woher kommt er?', 'options', jsonb_build_array('aus Bangladesch', 'aus Deutschland', 'aus England'), 'answerIndex', 1)
      )
    ), null, 'Played with the browser''s built-in speech synthesis; this is a practice aid, not a certified pronunciation grader.', 10, 9, 'published'),

  (v_lesson, 'writing', 'writing_prompt', 'assessment', 'Schreib 3-4 Sätze: Stelle dich vor.', 'Write 3-4 sentences: introduce yourself.',
    jsonb_build_object(
      'instructions', 'Write 3-4 sentences introducing yourself in German: your name, where you are from, and how you are today.',
      'referenceAnswer', 'Hallo! Ich heiße Fayaj. Ich komme aus Bangladesch. Mir geht es heute gut. Wie heißt du?',
      'rubric', jsonb_build_array('Uses "heißen" or "sein" correctly', 'Includes a greeting and a farewell or question', 'Spelling of key words is correct', 'At least 3 complete sentences')
    ), null, null, 15, 10, 'published'),

  (v_lesson, 'speaking', 'speaking_prompt', 'assessment', 'Rollenspiel: Begrüße einen Partner und stelle dich vor.', 'Roleplay: greet a partner and introduce yourself.',
    jsonb_build_object(
      'instructions', 'With a partner (or alone, speaking aloud), greet each other, exchange names, and ask how you are. Use formal "Sie" if you are meeting for the first time in a professional context, otherwise "du".',
      'modelDialogue', E'A: Guten Tag! Ich heiße ... Wie heißen Sie?\nB: Guten Tag! Ich heiße ... Wie geht es Ihnen?\nA: Danke, gut. Und Ihnen?',
      'modelDialogueEn', E'A: Good day! My name is ... What is your name?\nB: Good day! My name is ... How are you?\nA: Thanks, good. And you?',
      'rubric', jsonb_build_array('Correct greeting for time of day', 'Clear name exchange', 'Appropriate du/Sie register', 'Natural pronunciation of "ch", "ü", "ß" sounds')
    ), null, 'Self-assessment only: browser speech recognition is not a validated pronunciation grader in this app.', 15, 11, 'published');

  insert into public.curriculum_resources (lesson_id, title, url, provider, description, resource_type) values
  (v_lesson, 'Nicos Weg A1 - Episode 1: Hallo!', 'https://learngerman.dw.com/de/nicos-weg/c-36519697', 'DW Nicos Weg', 'Free beginner course episode covering first greetings.', 'video'),
  (v_lesson, 'Goethe-Institut A1 start German course overview', 'https://www.goethe.de/en/spr/kur/stu.html', 'Goethe-Institut', 'Official course and exam information for A1.', 'external_link');

  -- =====================================================================
  -- WEEK 2: Countries and languages
  -- =====================================================================
  select id into v_mod2 from public.modules where course_id = v_course_id and week_number = 2;

  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod2, 'Where are you from?',
      'Talk about countries, nationalities and languages using "kommen aus" and "sprechen".',
      array['vocabulary','grammar','reading','listening','writing','speaking'], 1, 'published', 35)
    returning id into v_lesson;

  insert into public.vocabulary (language_id, german_word, article, plural_form, english_meaning, example_sentence_de, example_sentence_en, cefr_level_id, lesson_id)
    values
    (v_lang_id, 'das Land', null, 'die Länder', 'country', 'Bangladesch ist ein schönes Land.', 'Bangladesh is a beautiful country.', v_a1_id, v_lesson),
    (v_lang_id, 'die Sprache', null, 'die Sprachen', 'language', 'Deutsch ist eine interessante Sprache.', 'German is an interesting language.', v_a1_id, v_lesson),
    (v_lang_id, 'kommen aus', null, null, 'to come from', 'Ich komme aus Bangladesch.', 'I come from Bangladesh.', v_a1_id, v_lesson),
    (v_lang_id, 'wohnen', null, null, 'to live/reside', 'Ich wohne in Dhaka.', 'I live in Dhaka.', v_a1_id, v_lesson),
    (v_lang_id, 'sprechen', null, null, 'to speak', 'Ich spreche ein bisschen Deutsch.', 'I speak a little German.', v_a1_id, v_lesson),
    (v_lang_id, 'Deutschland', null, null, 'Germany', 'Berlin liegt in Deutschland.', 'Berlin is in Germany.', v_a1_id, v_lesson),
    (v_lang_id, 'Bangladesch', null, null, 'Bangladesh', 'Dhaka ist die Hauptstadt von Bangladesch.', 'Dhaka is the capital of Bangladesh.', v_a1_id, v_lesson),
    (v_lang_id, 'Deutsch', null, null, 'German (language)', 'Wir lernen Deutsch.', 'We are learning German.', v_a1_id, v_lesson),
    (v_lang_id, 'Englisch', null, null, 'English (language)', 'Sie spricht gut Englisch.', 'She speaks English well.', v_a1_id, v_lesson),
    (v_lang_id, 'Bengalisch', null, null, 'Bengali (language)', 'Meine Muttersprache ist Bengalisch.', 'My mother tongue is Bengali.', v_a1_id, v_lesson);

  insert into public.exercises (lesson_id, skill, type, stage, prompt, prompt_en, content, correct_answer, explanation, points, sort_order, status)
  values
  (v_lesson, 'grammar', 'explanation', 'teach', 'Grammar focus: "kommen aus" and "sprechen"', null,
    jsonb_build_object(
      'body', '"kommen" (to come) is a regular verb: ich komme, du kommst, er/sie/es kommt. "sprechen" (to speak) is irregular -- its stem vowel changes from "e" to "i" for "du" and "er/sie/es" only: du sprichst, er/sie/es spricht, but ich spreche, wir sprechen. Saying where you live uses a different verb, "wohnen" ("Ich wohne in..."), which does not change for origin vs. residence -- the two can differ.',
      'examples', jsonb_build_array(
        jsonb_build_object('de', 'Ich komme aus Bangladesch.', 'en', 'I come from Bangladesh. (regular "kommen")'),
        jsonb_build_object('de', 'Er spricht Deutsch.', 'en', 'He speaks German. (irregular stem change: spricht, not "sprecht")'),
        jsonb_build_object('de', 'Du sprichst gut Englisch.', 'en', 'You speak English well. (same stem change for "du")')
      )
    ), null, null, 0, 1, 'published'),

  (v_lesson, 'reading', 'explanation', 'demonstrate', 'Worked example: introducing where you are from', null,
    jsonb_build_object(
      'worked_example', 'Ich heiße Fayaj. Ich komme aus Bangladesch und ich wohne in Dhaka. Meine Muttersprache ist Bengalisch, aber ich spreche auch Englisch. Jetzt lerne ich Deutsch, weil ich nach Deutschland reisen möchte.',
      'notes', jsonb_build_array(
        '"kommen aus" names the country of origin; "wohnen in" names where someone lives now -- here they are different places on purpose.',
        '"Muttersprache" (mother tongue) is named directly, then "sprechen" introduces each additional language.',
        '"weil ich nach Deutschland reisen möchte" gives a reason -- "weil" sends the verb to the end of its clause.'
      )
    ), null, null, 0, 2, 'published'),

  (v_lesson, 'vocabulary', 'flashcard_set', 'teach', 'Review countries & languages vocabulary', null,
    jsonb_build_object('vocabulary_ids', (select jsonb_agg(id) from public.vocabulary where lesson_id = v_lesson)), null, null, 5, 3, 'published'),

  (v_lesson, 'grammar', 'fill_blank', 'guided_practice', 'Komplettiere: Ich ___ aus Bangladesch. (kommen)', 'Complete the sentence: Ich ___ aus Bangladesch. (the verb "to come")',
    jsonb_build_object('sentence', 'Ich ___ aus Bangladesch.', 'hint', 'kommen'),
    jsonb_build_object('accepted', jsonb_build_array('komme')),
    '"kommen" (to come): ich komme, du kommst, er/sie/es kommt, wir kommen, ihr kommt, sie/Sie kommen.', 10, 4, 'published'),

  (v_lesson, 'grammar', 'multiple_choice', 'guided_practice', 'Welches Verb passt? Er ___ Deutsch und Englisch.', 'Which verb fits? Er ___ Deutsch und Englisch.',
    jsonb_build_object('question', 'Er ___ Deutsch und Englisch.', 'options', jsonb_build_array('spricht', 'sprechen', 'spreche', 'sprichst')),
    jsonb_build_object('index', 0),
    '"sprechen" is irregular in the du/er-sie-es forms: du sprichst, er/sie/es spricht.', 10, 5, 'published'),

  (v_lesson, 'grammar', 'sentence_order', 'guided_practice', 'Bring die Wörter in die richtige Reihenfolge.', 'Put the words in the correct order.',
    jsonb_build_object('words', jsonb_build_array('Woher', 'kommst', 'du?')),
    jsonb_build_object('sentence', 'Woher kommst du?'),
    '"Woher" (from where) starts the W-question, followed by the verb in position two.', 10, 6, 'published'),

  (v_lesson, 'reading', 'reading_comprehension', 'independent_practice', 'Lies den Text und beantworte die Fragen.', 'Read the text and answer the questions.',
    jsonb_build_object(
      'passage', E'Ich heiße Fayaj. Ich komme aus Bangladesch und ich wohne in Dhaka. Meine Muttersprache ist Bengalisch, aber ich spreche auch Englisch. Jetzt lerne ich Deutsch, weil ich nach Deutschland reisen möchte.',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Woher kommt Fayaj?', 'options', jsonb_build_array('aus Deutschland', 'aus Bangladesch', 'aus England'), 'answerIndex', 1),
        jsonb_build_object('q', 'Was ist seine Muttersprache?', 'options', jsonb_build_array('Deutsch', 'Englisch', 'Bengalisch'), 'answerIndex', 2),
        jsonb_build_object('q', 'Warum lernt er Deutsch?', 'options', jsonb_build_array('für die Arbeit', 'er möchte nach Deutschland reisen', 'für die Schule'), 'answerIndex', 1)
      )
    ), null, null, 15, 7, 'published'),

  (v_lesson, 'listening', 'listening_comprehension', 'independent_practice', 'Hör zu und beantworte die Fragen.', 'Listen and answer the questions.',
    jsonb_build_object(
      'transcript', 'Hallo, ich heiße Lena. Ich komme aus Deutschland, aber ich wohne jetzt in Dhaka. Ich spreche Deutsch und ein bisschen Bengalisch.',
      'ttsLang', 'de-DE',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Woher kommt Lena?', 'options', jsonb_build_array('aus Bangladesch', 'aus Deutschland'), 'answerIndex', 1),
        jsonb_build_object('q', 'Wo wohnt sie jetzt?', 'options', jsonb_build_array('in Dhaka', 'in Berlin'), 'answerIndex', 0)
      )
    ), null, null, 10, 8, 'published'),

  (v_lesson, 'writing', 'writing_prompt', 'assessment', 'Schreib 3-4 Sätze über dich: Land, Sprache, Wohnort.', 'Write 3-4 sentences about yourself: country, language, where you live.',
    jsonb_build_object(
      'instructions', 'Write 3-4 sentences about where you come from, where you live, and which languages you speak.',
      'referenceAnswer', 'Ich komme aus Bangladesch. Ich wohne in Dhaka. Meine Muttersprache ist Bengalisch, aber ich spreche auch Englisch und ein bisschen Deutsch.',
      'rubric', jsonb_build_array('Uses "kommen aus" and "wohnen in" correctly', 'Names at least one language with "sprechen"', 'At least 3 complete sentences')
    ), null, null, 15, 9, 'published'),

  (v_lesson, 'speaking', 'speaking_prompt', 'assessment', 'Sprich: Beantworte "Woher kommst du?" und "Welche Sprachen sprichst du?"', 'Speak: answer "Woher kommst du?" (Where are you from?) and "Welche Sprachen sprichst du?" (What languages do you speak?)',
    jsonb_build_object(
      'instructions', 'Speak aloud (or with a partner): say where you are from, where you live, and which languages you speak.',
      'modelDialogue', E'A: Woher kommst du?\nB: Ich komme aus ... Und du?\nA: Ich komme aus ... Welche Sprachen sprichst du?\nB: Ich spreche ... und ein bisschen Deutsch.',
      'modelDialogueEn', E'A: Where are you from?\nB: I''m from ... And you?\nA: I''m from ... What languages do you speak?\nB: I speak ... and a little German.',
      'rubric', jsonb_build_array('Correct use of "kommen aus"', 'Correct use of "sprechen"', 'Clear pronunciation of country/language names')
    ), null, null, 15, 10, 'published');

  insert into public.curriculum_resources (lesson_id, title, url, provider, description, resource_type) values
  (v_lesson, 'Nicos Weg A1 - Countries & origins', 'https://learngerman.dw.com/de/nicos-weg/c-36519697', 'DW Nicos Weg', 'Related free episodes on introducing yourself and your origin.', 'video'),
  (v_lesson, 'VHS-Lernportal A1 modules', 'https://www.vhs-lernportal.de/', 'VHS-Lernportal', 'Free structured A1-B1 practice modules.', 'external_link');

  -- =====================================================================
  -- WEEK 3: Numbers and personal information
  -- =====================================================================
  select id into v_mod3 from public.modules where course_id = v_course_id and week_number = 3;

  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod3, 'Numbers, age and contact details',
      'Learn core numbers for everyday use, and ask and give your age, phone number and address.',
      array['vocabulary','grammar','reading','listening','writing','speaking'], 1, 'published', 35)
    returning id into v_lesson;

  insert into public.vocabulary (language_id, german_word, article, plural_form, english_meaning, example_sentence_de, example_sentence_en, cefr_level_id, lesson_id)
    values
    (v_lang_id, 'null', null, null, 'zero', 'Meine Hausnummer ist null... nein, das ist ein Witz!', '(joke) my house number is zero', v_a1_id, v_lesson),
    (v_lang_id, 'eins', null, null, 'one', 'Ich habe eine Schwester.', 'I have one sister.', v_a1_id, v_lesson),
    (v_lang_id, 'zwei', null, null, 'two', 'Ich habe zwei Brüder.', 'I have two brothers.', v_a1_id, v_lesson),
    (v_lang_id, 'drei', null, null, 'three', 'Meine Telefonnummer beginnt mit einer drei.', 'My phone number starts with a three.', v_a1_id, v_lesson),
    (v_lang_id, 'vier', null, null, 'four', 'Wir sind zu viert in der Familie.', 'There are four of us in the family.', v_a1_id, v_lesson),
    (v_lang_id, 'fünf', null, null, 'five', 'Der Kurs dauert fünf Wochen.', 'The course lasts five weeks.', v_a1_id, v_lesson),
    (v_lang_id, 'sechs', null, null, 'six', 'Ich stehe um sechs Uhr auf.', 'I get up at six o''clock.', v_a1_id, v_lesson),
    (v_lang_id, 'sieben', null, null, 'seven', 'Ich warte seit sieben Minuten.', 'I have been waiting for seven minutes.', v_a1_id, v_lesson),
    (v_lang_id, 'acht', null, null, 'eight', 'Das Geschäft öffnet um acht Uhr.', 'The shop opens at eight o''clock.', v_a1_id, v_lesson),
    (v_lang_id, 'neun', null, null, 'nine', 'Das Zimmer hat die Nummer neun.', 'The room is number nine.', v_a1_id, v_lesson),
    (v_lang_id, 'zehn', null, null, 'ten', 'Ich lerne seit zehn Tagen Deutsch.', 'I have been learning German for ten days.', v_a1_id, v_lesson),
    (v_lang_id, 'zwanzig', null, null, 'twenty', 'Ich bin zwanzig Jahre alt.', 'I am twenty years old.', v_a1_id, v_lesson),
    (v_lang_id, 'einundzwanzig', null, null, 'twenty-one', 'Ich bin einundzwanzig Jahre alt: "ein" + "und" + "zwanzig".', 'I am twenty-one: the pattern is "one" + "and" + "twenty" (same pattern for 22-99, e.g. "zweiundzwanzig" = 22).', v_a1_id, v_lesson),
    (v_lang_id, 'die Telefonnummer', null, 'die Telefonnummern', 'phone number', 'Wie ist deine Telefonnummer?', 'What is your phone number?', v_a1_id, v_lesson),
    (v_lang_id, 'das Alter', null, null, 'age', 'Wie alt bist du?', 'How old are you?', v_a1_id, v_lesson),
    (v_lang_id, 'die Adresse', null, 'die Adressen', 'address', 'Meine Adresse ist Hauptstraße 5.', 'My address is Hauptstraße 5.', v_a1_id, v_lesson),
    (v_lang_id, 'die Straße', null, 'die Straßen', 'street', 'Die Schule ist in dieser Straße.', 'The school is on this street.', v_a1_id, v_lesson);

  insert into public.exercises (lesson_id, skill, type, stage, prompt, prompt_en, content, correct_answer, explanation, points, sort_order, status)
  values
  (v_lesson, 'grammar', 'explanation', 'teach', 'Grammar focus: age with "sein", and numbers 0-21', null,
    jsonb_build_object(
      'body', 'German asks and states age with "sein" (to be) + number + "Jahre alt" -- never with "haben" (to have) as English speakers might expect from "I have 20 years" in some other languages. Numbers 0-12 are single words to memorize; 13-19 mostly add "-zehn"; numbers 21-99 use a reversed compound pattern: the ones digit, then "und", then the tens word, all as one word -- "einundzwanzig" (twenty-one) is literally "one-and-twenty".',
      'examples', jsonb_build_array(
        jsonb_build_object('de', 'Ich bin zwanzig Jahre alt.', 'en', 'I am twenty years old. (sein, not haben)'),
        jsonb_build_object('de', 'Wie alt bist du?', 'en', 'How old are you?'),
        jsonb_build_object('de', 'einundzwanzig', 'en', 'twenty-one -- "ein" + "und" + "zwanzig", same pattern through 99')
      )
    ), null, null, 0, 1, 'published'),

  (v_lesson, 'reading', 'explanation', 'demonstrate', 'Worked example: a registration form', null,
    jsonb_build_object(
      'worked_example', E'Anmeldeformular\nName: Fayaj Khan\nAlter: 22 Jahre\nAdresse: Grünstraße 12, Berlin\nTelefonnummer: 0176 1234567',
      'notes', jsonb_build_array(
        '"Alter: 22 Jahre" states age as a form field -- in speech this becomes "Ich bin 22 Jahre alt."',
        '"Adresse" pairs a street+number ("Grünstraße 12") with a city ("Berlin").',
        'A German phone number is normally read out digit by digit, not as whole numbers.'
      )
    ), null, null, 0, 2, 'published'),

  (v_lesson, 'vocabulary', 'flashcard_set', 'teach', 'Review numbers & personal info vocabulary', null,
    jsonb_build_object('vocabulary_ids', (select jsonb_agg(id) from public.vocabulary where lesson_id = v_lesson)), null, null, 5, 3, 'published'),

  (v_lesson, 'grammar', 'multiple_choice', 'guided_practice', 'Wie fragt man nach dem Alter?', 'How do you ask about someone''s age?',
    jsonb_build_object('question', 'Wie fragt man nach dem Alter?', 'options', jsonb_build_array('Wie alt bist du?', 'Wie heißt du?', 'Wo wohnst du?', 'Was sprichst du?')),
    jsonb_build_object('index', 0), null, 10, 4, 'published'),

  (v_lesson, 'grammar', 'fill_blank', 'guided_practice', 'Komplettiere: Ich ___ zwanzig Jahre alt. (sein)', 'Complete the sentence: Ich ___ zwanzig Jahre alt. (the verb "to be")',
    jsonb_build_object('sentence', 'Ich ___ zwanzig Jahre alt.', 'hint', 'sein'),
    jsonb_build_object('accepted', jsonb_build_array('bin')),
    'Age in German uses "sein" + number + "Jahre alt", not "haben" as in English.', 10, 5, 'published'),

  (v_lesson, 'grammar', 'sentence_order', 'guided_practice', 'Bring die Wörter in die richtige Reihenfolge.', 'Put the words in the correct order.',
    jsonb_build_object('words', jsonb_build_array('Wie', 'ist', 'deine', 'Telefonnummer?')),
    jsonb_build_object('sentence', 'Wie ist deine Telefonnummer?'), null, 10, 6, 'published'),

  (v_lesson, 'reading', 'reading_comprehension', 'independent_practice', 'Lies das Formular und beantworte die Fragen.', 'Read the form and answer the questions.',
    jsonb_build_object(
      'passage', E'Anmeldeformular\nName: Fayaj Khan\nAlter: 22 Jahre\nAdresse: Grünstraße 12, Berlin\nTelefonnummer: 0176 1234567',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Wie alt ist die Person?', 'options', jsonb_build_array('12', '22', '0176'), 'answerIndex', 1),
        jsonb_build_object('q', 'In welcher Stadt wohnt sie?', 'options', jsonb_build_array('Dhaka', 'Berlin', 'Hamburg'), 'answerIndex', 1)
      )
    ), null, null, 15, 7, 'published'),

  (v_lesson, 'listening', 'listening_comprehension', 'independent_practice', 'Hör zu und notiere die Zahlen.', 'Listen and note the numbers.',
    jsonb_build_object(
      'transcript', 'Meine Telefonnummer ist null eins sieben sechs, eins zwei drei vier fünf sechs sieben. Ich bin einundzwanzig Jahre alt.',
      'ttsLang', 'de-DE',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Wie alt ist die Person?', 'options', jsonb_build_array('21', '12', '17'), 'answerIndex', 0)
      )
    ), null, null, 10, 8, 'published'),

  (v_lesson, 'writing', 'writing_prompt', 'assessment', 'Schreib einen kurzen Steckbrief über dich.', 'Write a short personal profile about yourself.',
    jsonb_build_object(
      'instructions', 'Write a short personal profile: name, age, address, phone number (you may invent a fictional number for practice).',
      'referenceAnswer', 'Ich heiße Fayaj. Ich bin zweiundzwanzig Jahre alt. Meine Adresse ist Grünstraße 12. Meine Telefonnummer ist 0176 1234567.',
      'rubric', jsonb_build_array('Age given with "sein ... Jahre alt"', 'Address and phone number included', 'Numbers spelled or written correctly')
    ), null, null, 15, 9, 'published'),

  (v_lesson, 'speaking', 'speaking_prompt', 'assessment', 'Sprich: Stelle und beantworte Fragen zu Alter, Adresse, Telefonnummer.', 'Speak: ask and answer questions about age, address, and phone number.',
    jsonb_build_object(
      'instructions', 'Practice asking and answering: Wie alt bist du? Wie ist deine Adresse? Wie ist deine Telefonnummer?',
      'modelDialogue', E'A: Wie alt bist du?\nB: Ich bin ... Jahre alt. Und du?\nA: Wie ist deine Telefonnummer?\nB: Meine Telefonnummer ist ...',
      'modelDialogueEn', E'A: How old are you?\nB: I am ... years old. And you?\nA: What is your phone number?\nB: My phone number is ...',
      'rubric', jsonb_build_array('Correctly says numbers aloud', 'Correct "Jahre alt" construction', 'Clear, confident delivery')
    ), null, null, 15, 10, 'published');

  insert into public.curriculum_resources (lesson_id, title, url, provider, description, resource_type) values
  (v_lesson, 'Goethe-Institut: numbers & everyday phrases', 'https://www.goethe.de/en/spr/kur/stu.html', 'Goethe-Institut', 'Official supplementary A1 materials overview.', 'external_link'),
  (v_lesson, 'Easy German - street interviews', 'https://www.youtube.com/@EasyGerman', 'Easy German', 'Real-life native speaker interviews with subtitles.', 'video');

  -- =====================================================================
  -- WEEK 4: Food, drinks and ordering
  -- =====================================================================
  select id into v_mod4 from public.modules where course_id = v_course_id and week_number = 4;

  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod4, 'Ordering food and drinks',
      'Order at a cafe or restaurant using "möchten" and basic food vocabulary.',
      array['vocabulary','grammar','reading','listening','writing','speaking'], 1, 'published', 35)
    returning id into v_lesson;

  insert into public.vocabulary (language_id, german_word, article, plural_form, english_meaning, example_sentence_de, example_sentence_en, cefr_level_id, lesson_id)
    values
    (v_lang_id, 'das Brot', null, 'die Brote', 'bread', 'Ich möchte ein Brot, bitte.', 'I would like a bread, please.', v_a1_id, v_lesson),
    (v_lang_id, 'der Kaffee', null, 'die Kaffees', 'coffee', 'Ein Kaffee, bitte.', 'A coffee, please.', v_a1_id, v_lesson),
    (v_lang_id, 'der Tee', null, 'die Tees', 'tea', 'Ich trinke gern Tee.', 'I like drinking tea.', v_a1_id, v_lesson),
    (v_lang_id, 'das Wasser', null, null, 'water', 'Ein Wasser, bitte.', 'A water, please.', v_a1_id, v_lesson),
    (v_lang_id, 'die Suppe', null, 'die Suppen', 'soup', 'Die Suppe ist sehr lecker.', 'The soup is very tasty.', v_a1_id, v_lesson),
    (v_lang_id, 'bestellen', null, null, 'to order', 'Ich möchte bestellen.', 'I would like to order.', v_a1_id, v_lesson),
    (v_lang_id, 'möchten', null, null, 'would like', 'Ich möchte einen Kaffee.', 'I would like a coffee.', v_a1_id, v_lesson),
    (v_lang_id, 'die Rechnung', null, 'die Rechnungen', 'the bill', 'Die Rechnung, bitte!', 'The bill, please!', v_a1_id, v_lesson),
    (v_lang_id, 'lecker', null, null, 'tasty', 'Das Essen ist lecker!', 'The food is tasty!', v_a1_id, v_lesson),
    (v_lang_id, 'der Kellner', null, 'die Kellner', 'waiter', 'Der Kellner bringt die Speisekarte.', 'The waiter brings the menu.', v_a1_id, v_lesson);

  insert into public.exercises (lesson_id, skill, type, stage, prompt, prompt_en, content, correct_answer, explanation, points, sort_order, status)
  values
  (v_lesson, 'grammar', 'explanation', 'teach', 'Grammar focus: "möchten" and polite ordering', null,
    jsonb_build_object(
      'body', '"möchten" (would like) is the polite way to ask for something, used instead of the blunter "wollen" (to want): ich möchte, du möchtest, er/sie/es möchte, wir möchten, ihr möchtet, sie/Sie möchten. Ordering phrases typically end with "bitte" (please), and asking for the bill uses "die Rechnung, bitte!".',
      'examples', jsonb_build_array(
        jsonb_build_object('de', 'Ich möchte einen Kaffee, bitte.', 'en', 'I would like a coffee, please.'),
        jsonb_build_object('de', 'Was möchten Sie?', 'en', 'What would you like? (formal "Sie")'),
        jsonb_build_object('de', 'Die Rechnung, bitte!', 'en', 'The bill, please!')
      )
    ), null, null, 0, 1, 'published'),

  (v_lesson, 'reading', 'explanation', 'demonstrate', 'Worked example: ordering at a cafe', null,
    jsonb_build_object(
      'worked_example', 'Kellner: Guten Tag! Was möchten Sie? Gast: Ich möchte einen Kaffee und ein Brot mit Käse, bitte. Kellner: Gerne. Noch etwas? Gast: Nein danke. Die Rechnung, bitte!',
      'notes', jsonb_build_array(
        'The waiter opens with "Was möchten Sie?" -- the formal "Sie" form, standard between strangers in service settings.',
        'The guest orders two items joined with "und", each preceded by "einen"/"ein" matching the noun''s gender.',
        'The exchange closes with "Noch etwas?" (anything else?) -> "Nein danke" -> the bill request.'
      )
    ), null, null, 0, 2, 'published'),

  (v_lesson, 'vocabulary', 'flashcard_set', 'teach', 'Review food & drink vocabulary', null,
    jsonb_build_object('vocabulary_ids', (select jsonb_agg(id) from public.vocabulary where lesson_id = v_lesson)), null, null, 5, 3, 'published'),

  (v_lesson, 'grammar', 'fill_blank', 'guided_practice', 'Komplettiere: Ich ___ einen Kaffee. (möchten)', 'Complete the sentence: Ich ___ einen Kaffee. (the verb "would like")',
    jsonb_build_object('sentence', 'Ich ___ einen Kaffee.', 'hint', 'möchten'),
    jsonb_build_object('accepted', jsonb_build_array('möchte', 'moechte')),
    '"möchten" (would like): ich möchte, du möchtest, er/sie/es möchte, wir möchten, ihr möchtet, sie/Sie möchten.', 10, 4, 'published'),

  (v_lesson, 'grammar', 'multiple_choice', 'guided_practice', 'Welcher Artikel? ___ Rechnung', 'Which article fits? ___ Rechnung (the bill)',
    jsonb_build_object('question', 'Welcher Artikel passt? ___ Rechnung', 'options', jsonb_build_array('der', 'die', 'das')),
    jsonb_build_object('index', 1), '"die Rechnung" is feminine.', 10, 5, 'published'),

  (v_lesson, 'grammar', 'sentence_order', 'guided_practice', 'Bring die Wörter in die richtige Reihenfolge.', 'Put the words in the correct order.',
    jsonb_build_object('words', jsonb_build_array('Ich', 'möchte', 'einen', 'Kaffee,', 'bitte.')),
    jsonb_build_object('sentence', 'Ich möchte einen Kaffee, bitte.'), null, 10, 6, 'published'),

  (v_lesson, 'reading', 'reading_comprehension', 'independent_practice', 'Lies die Speisekarte und beantworte die Fragen.', 'Read the menu and answer the questions.',
    jsonb_build_object(
      'passage', E'Speisekarte\nKaffee - 2,50 Euro\nTee - 2,00 Euro\nSuppe des Tages - 4,50 Euro\nBrot mit Käse - 3,00 Euro\nWasser - 1,50 Euro',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Was kostet die Suppe?', 'options', jsonb_build_array('2,50 Euro', '4,50 Euro', '3,00 Euro'), 'answerIndex', 1),
        jsonb_build_object('q', 'Was ist billiger: Tee oder Kaffee?', 'options', jsonb_build_array('Tee', 'Kaffee', 'gleich teuer'), 'answerIndex', 0)
      )
    ), null, null, 15, 7, 'published'),

  (v_lesson, 'listening', 'listening_comprehension', 'independent_practice', 'Hör den Dialog im Café an und beantworte die Fragen.', 'Listen to the cafe dialogue and answer the questions.',
    jsonb_build_object(
      'transcript', 'Kellner: Guten Tag! Was möchten Sie? Gast: Ich möchte einen Kaffee und ein Brot mit Käse, bitte. Kellner: Gerne. Noch etwas? Gast: Nein danke. Die Rechnung, bitte!',
      'ttsLang', 'de-DE',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Was bestellt der Gast?', 'options', jsonb_build_array('Tee und Suppe', 'Kaffee und Brot mit Käse', 'Wasser'), 'answerIndex', 1)
      )
    ), null, null, 10, 8, 'published'),

  (v_lesson, 'writing', 'writing_prompt', 'assessment', 'Schreib eine Bestellung im Café.', 'Write a cafe order.',
    jsonb_build_object(
      'instructions', 'Write a short dialogue (4-6 lines) between a customer and a waiter ordering food and drinks, and asking for the bill.',
      'referenceAnswer', E'Kellner: Guten Tag! Was möchten Sie?\nGast: Ich möchte einen Tee und eine Suppe, bitte.\nKellner: Gerne, kommt sofort.\nGast: Danke. Die Rechnung, bitte!',
      'rubric', jsonb_build_array('Uses "möchten" correctly', 'Includes at least two menu items', 'Includes a polite request for the bill')
    ), null, null, 15, 9, 'published'),

  (v_lesson, 'speaking', 'speaking_prompt', 'assessment', 'Rollenspiel: Bestelle im Café.', 'Roleplay: order at a cafe.',
    jsonb_build_object(
      'instructions', 'With a partner, roleplay a cafe order: one is the waiter, one is the customer. Order at least two items and ask for the bill.',
      'modelDialogue', E'Kellner: Was möchten Sie?\nGast: Ich möchte ... und ... , bitte.\nKellner: Gerne. Noch etwas?\nGast: Nein, danke. Die Rechnung, bitte!',
      'modelDialogueEn', E'Waiter: What would you like?\nGuest: I would like ... and ..., please.\nWaiter: Sure. Anything else?\nGuest: No, thanks. The bill, please!',
      'rubric', jsonb_build_array('Correct "möchten" conjugation', 'Natural ordering phrases', 'Polite register throughout')
    ), null, null, 15, 10, 'published'),

  (v_lesson, 'speaking', 'speaking_prompt', 'assessment', 'Unabhängige Sprechübung: Beschreibe dein Lieblingsessen.', 'Independent speaking practice: describe your favourite food.',
    jsonb_build_object(
      'instructions', 'Speak for 1 minute, unscripted, describing your favourite food or drink and why you like it, in German.',
      'rubric', jsonb_build_array('Speaks for close to the full minute', 'Uses at least 3 food/drink words from this lesson', 'Uses "lecker" or a similar opinion word')
    ), null, null, 10, 11, 'published');

  insert into public.curriculum_resources (lesson_id, title, url, provider, description, resource_type) values
  (v_lesson, 'Nicos Weg A1 - Im Café / Restaurant', 'https://learngerman.dw.com/de/nicos-weg/c-36519697', 'DW Nicos Weg', 'Related free episodes on ordering food.', 'video'),
  (v_lesson, 'Netzwerk neu A1 companion materials', 'https://www.klett-sprachen.de/netzwerk-neu/', 'Netzwerk neu', 'Official textbook companion site (purchase/reference only).', 'external_link');

  -- =====================================================================
  -- WEEK 5: Shopping and prices
  -- =====================================================================
  select id into v_mod from public.modules where course_id = v_course_id and week_number = 5;

  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod, 'Shopping and asking about prices',
      'Shop for clothes and everyday items, ask "Was kostet das?", and talk about size, colour and price.',
      array['vocabulary','grammar','reading','listening','writing','speaking'], 1, 'published', 35)
    returning id into v_lesson;

  insert into public.vocabulary (language_id, german_word, article, plural_form, english_meaning, example_sentence_de, example_sentence_en, cefr_level_id, lesson_id)
    values
    (v_lang_id, 'das Geschäft', null, 'die Geschäfte', 'shop/store', 'Das Geschäft öffnet um neun Uhr.', 'The shop opens at nine o''clock.', v_a1_id, v_lesson),
    (v_lang_id, 'der Preis', null, 'die Preise', 'price', 'Wie ist der Preis für dieses Hemd?', 'What is the price of this shirt?', v_a1_id, v_lesson),
    (v_lang_id, 'kaufen', null, null, 'to buy', 'Ich möchte eine Hose kaufen.', 'I would like to buy a pair of trousers.', v_a1_id, v_lesson),
    (v_lang_id, 'kosten', null, null, 'to cost', 'Was kostet das?', 'What does that cost?', v_a1_id, v_lesson),
    (v_lang_id, 'billig', null, null, 'cheap', 'Dieser Rock ist billig.', 'This skirt is cheap.', v_a1_id, v_lesson),
    (v_lang_id, 'teuer', null, null, 'expensive', 'Das Kleid ist zu teuer.', 'The dress is too expensive.', v_a1_id, v_lesson),
    (v_lang_id, 'die Kleidung', null, null, 'clothing', 'Ich brauche neue Kleidung.', 'I need new clothes.', v_a1_id, v_lesson),
    (v_lang_id, 'das Hemd', null, 'die Hemden', 'shirt', 'Das Hemd ist blau.', 'The shirt is blue.', v_a1_id, v_lesson),
    (v_lang_id, 'die Hose', null, 'die Hosen', 'trousers/pants', 'Die Hose passt gut.', 'The trousers fit well.', v_a1_id, v_lesson),
    (v_lang_id, 'die Größe', null, 'die Größen', 'size', 'Welche Größe brauchen Sie?', 'What size do you need?', v_a1_id, v_lesson),
    (v_lang_id, 'bezahlen', null, null, 'to pay', 'Ich bezahle mit Karte.', 'I am paying by card.', v_a1_id, v_lesson),
    (v_lang_id, 'das Bargeld', null, null, 'cash', 'Ich habe kein Bargeld dabei.', 'I don''t have any cash on me.', v_a1_id, v_lesson);

  insert into public.exercises (lesson_id, skill, type, stage, prompt, prompt_en, content, correct_answer, explanation, points, sort_order, status)
  values
  (v_lesson, 'grammar', 'explanation', 'teach', 'Grammar focus: "kosten"/"bezahlen" and asking the price', null,
    jsonb_build_object(
      'body', '"kosten" (to cost) is used from the item''s point of view ("Das Hemd kostet zwanzig Euro"), while "bezahlen" (to pay) is used from the customer''s point of view ("Ich bezahle mit Karte"). The standard question for a price is "Was kostet das/dieses/diese...?" -- it does not use "sein" the way English "how much is this" does.',
      'examples', jsonb_build_array(
        jsonb_build_object('de', 'Was kostet das Hemd?', 'en', 'What does the shirt cost?'),
        jsonb_build_object('de', 'Es kostet zwanzig Euro.', 'en', 'It costs twenty euros.'),
        jsonb_build_object('de', 'Ich bezahle mit Karte.', 'en', 'I am paying by card.')
      )
    ), null, null, 0, 1, 'published'),

  (v_lesson, 'reading', 'explanation', 'demonstrate', 'Worked example: buying a shirt', null,
    jsonb_build_object(
      'worked_example', 'Verkäufer: Guten Tag! Kann ich Ihnen helfen? Kundin: Ja, ich suche ein Hemd in Größe M. Verkäufer: Hier, bitte. Es kostet zwanzig Euro. Kundin: Gut, ich nehme es. Kann ich mit Karte bezahlen? Verkäufer: Ja, natürlich.',
      'notes', jsonb_build_array(
        '"Kann ich Ihnen helfen?" (Can I help you?) is a standard shop-assistant opener, formal "Sie".',
        '"ich suche" (I am looking for) + size names what the customer wants before any price is mentioned.',
        '"Kann ich mit Karte bezahlen?" checks the payment method is accepted before committing to buy.'
      )
    ), null, null, 0, 2, 'published'),

  (v_lesson, 'vocabulary', 'flashcard_set', 'teach', 'Review shopping & price vocabulary', null,
    jsonb_build_object('vocabulary_ids', (select jsonb_agg(id) from public.vocabulary where lesson_id = v_lesson)), null, null, 5, 3, 'published'),

  (v_lesson, 'grammar', 'multiple_choice', 'guided_practice', 'Wie fragt man nach dem Preis?', 'How do you ask about the price?',
    jsonb_build_object('question', 'Wie fragt man nach dem Preis?', 'options', jsonb_build_array('Was kostet das?', 'Wie heißt das?', 'Wo ist das?', 'Wer kauft das?')),
    jsonb_build_object('index', 0), null, 10, 4, 'published'),

  (v_lesson, 'grammar', 'fill_blank', 'guided_practice', 'Komplettiere: Ich ___ mit Karte. (bezahlen)', 'Complete the sentence: Ich ___ mit Karte. (the verb "to pay")',
    jsonb_build_object('sentence', 'Ich ___ mit Karte.', 'hint', 'bezahlen'),
    jsonb_build_object('accepted', jsonb_build_array('bezahle')),
    '"bezahlen" (to pay): ich bezahle, du bezahlst, er/sie/es bezahlt.', 10, 5, 'published'),

  (v_lesson, 'grammar', 'sentence_order', 'guided_practice', 'Bring die Wörter in die richtige Reihenfolge.', 'Put the words in the correct order.',
    jsonb_build_object('words', jsonb_build_array('Was', 'kostet', 'das', 'Hemd?')),
    jsonb_build_object('sentence', 'Was kostet das Hemd?'), null, 10, 6, 'published'),

  (v_lesson, 'reading', 'reading_comprehension', 'independent_practice', 'Lies das Preisschild und beantworte die Fragen.', 'Read the price tag and answer the questions.',
    jsonb_build_object(
      'passage', E'Sonderangebot!\nHemd (blau, Größe M) - 19,99 Euro\nHose (schwarz, Größe L) - 29,99 Euro\nRock (rot, Größe S) - 15,99 Euro\nBezahlung: Karte oder Bargeld',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Was kostet die Hose?', 'options', jsonb_build_array('19,99 Euro', '29,99 Euro', '15,99 Euro'), 'answerIndex', 1),
        jsonb_build_object('q', 'Welche Farbe hat das Hemd?', 'options', jsonb_build_array('rot', 'schwarz', 'blau'), 'answerIndex', 2),
        jsonb_build_object('q', 'Wie kann man bezahlen?', 'options', jsonb_build_array('nur Bargeld', 'nur Karte', 'Karte oder Bargeld'), 'answerIndex', 2)
      )
    ), null, null, 15, 7, 'published'),

  (v_lesson, 'listening', 'listening_comprehension', 'independent_practice', 'Hör den Dialog im Geschäft an und beantworte die Fragen.', 'Listen to the shop dialogue and answer the questions.',
    jsonb_build_object(
      'transcript', 'Verkäufer: Guten Tag! Kann ich Ihnen helfen? Kundin: Ja, ich suche ein Hemd in Größe M. Verkäufer: Hier, bitte. Es kostet zwanzig Euro. Kundin: Gut, ich nehme es. Kann ich mit Karte bezahlen? Verkäufer: Ja, natürlich.',
      'ttsLang', 'de-DE',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Was sucht die Kundin?', 'options', jsonb_build_array('eine Hose', 'ein Hemd', 'einen Rock'), 'answerIndex', 1),
        jsonb_build_object('q', 'Wie bezahlt sie?', 'options', jsonb_build_array('mit Bargeld', 'mit Karte'), 'answerIndex', 1)
      )
    ), null, null, 10, 8, 'published'),

  (v_lesson, 'writing', 'writing_prompt', 'assessment', 'Schreib einen kurzen Dialog beim Einkaufen.', 'Write a short shopping dialogue.',
    jsonb_build_object(
      'instructions', 'Write a short dialogue (4-6 lines) between a shop assistant and a customer: ask about size, colour and price, then pay.',
      'referenceAnswer', E'Verkäufer: Guten Tag! Kann ich Ihnen helfen?\nKundin: Ja, was kostet diese Hose?\nVerkäufer: Sie kostet dreißig Euro.\nKundin: Gut, ich nehme sie. Ich bezahle mit Karte.',
      'rubric', jsonb_build_array('Asks about price with "kosten"', 'Mentions size or colour', 'Includes a payment method')
    ), null, null, 15, 9, 'published'),

  (v_lesson, 'speaking', 'speaking_prompt', 'assessment', 'Rollenspiel: Kaufe Kleidung im Geschäft.', 'Roleplay: buy clothing in a shop.',
    jsonb_build_object(
      'instructions', 'With a partner, roleplay buying an item of clothing: ask the price, ask for a different size if needed, and pay.',
      'modelDialogue', E'Kunde: Was kostet dieses Hemd?\nVerkäuferin: Es kostet ... Euro.\nKunde: Haben Sie es auch in Größe ...?\nVerkäuferin: Ja, hier bitte.',
      'modelDialogueEn', E'Customer: What does this shirt cost?\nShop assistant: It costs ... euros.\nCustomer: Do you also have it in size ...?\nShop assistant: Yes, here you go.',
      'rubric', jsonb_build_array('Correct use of "kosten" and a number', 'Asks about size or colour', 'Polite closing (bezahlen/danke)')
    ), null, null, 15, 10, 'published'),

  (v_lesson, 'speaking', 'speaking_prompt', 'assessment', 'Unabhängige Sprechübung: Beschreibe einen Einkauf.', 'Independent speaking practice: describe a purchase.',
    jsonb_build_object(
      'instructions', 'Speak for 1 minute, unscripted, describing something you recently bought (or would like to buy): what it was, what it cost, and whether it was billig or teuer.',
      'rubric', jsonb_build_array('Speaks for close to the full minute', 'Uses "kaufen" or "kosten"', 'Uses "billig" or "teuer" with an opinion')
    ), null, null, 10, 11, 'published');

  insert into public.curriculum_resources (lesson_id, title, url, provider, description, resource_type) values
  (v_lesson, 'Nicos Weg A1 - Einkaufen', 'https://learngerman.dw.com/de/nicos-weg/c-36519697', 'DW Nicos Weg', 'Related free episodes on shopping and prices.', 'video'),
  (v_lesson, 'VHS-Lernportal A1 shopping unit', 'https://www.vhs-lernportal.de/', 'VHS-Lernportal', 'Free structured practice covering shopping vocabulary.', 'external_link');

  -- =====================================================================
  -- WEEK 6: Daily routines and time
  -- =====================================================================
  select id into v_mod from public.modules where course_id = v_course_id and week_number = 6;

  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod, 'Telling the time and describing your day',
      'Tell the time, describe your daily routine with separable verbs like "aufstehen", and talk about parts of the day.',
      array['vocabulary','grammar','reading','listening','writing','speaking'], 1, 'published', 35)
    returning id into v_lesson;

  insert into public.vocabulary (language_id, german_word, article, plural_form, english_meaning, example_sentence_de, example_sentence_en, cefr_level_id, lesson_id)
    values
    (v_lang_id, 'aufstehen', null, null, 'to get up', 'Ich stehe um sieben Uhr auf.', 'I get up at seven o''clock.', v_a1_id, v_lesson),
    (v_lang_id, 'frühstücken', null, null, 'to have breakfast', 'Ich frühstücke um acht Uhr.', 'I have breakfast at eight o''clock.', v_a1_id, v_lesson),
    (v_lang_id, 'arbeiten', null, null, 'to work', 'Ich arbeite von neun bis fünf.', 'I work from nine to five.', v_a1_id, v_lesson),
    (v_lang_id, 'die Uhrzeit', null, 'die Uhrzeiten', 'time (of day)', 'Wie ist die Uhrzeit?', 'What is the time?', v_a1_id, v_lesson),
    (v_lang_id, 'schlafen gehen', null, null, 'to go to sleep', 'Ich gehe um elf Uhr schlafen.', 'I go to sleep at eleven o''clock.', v_a1_id, v_lesson),
    (v_lang_id, 'morgens', null, null, 'in the morning', 'Morgens trinke ich Kaffee.', 'In the morning I drink coffee.', v_a1_id, v_lesson),
    (v_lang_id, 'mittags', null, null, 'at midday', 'Mittags esse ich zu Hause.', 'At midday I eat at home.', v_a1_id, v_lesson),
    (v_lang_id, 'abends', null, null, 'in the evening', 'Abends lese ich gern.', 'In the evening I like to read.', v_a1_id, v_lesson),
    (v_lang_id, 'der Tag', null, 'die Tage', 'day', 'Heute ist ein schöner Tag.', 'Today is a nice day.', v_a1_id, v_lesson),
    (v_lang_id, 'die Woche', null, 'die Wochen', 'week', 'Die Woche hat sieben Tage.', 'The week has seven days.', v_a1_id, v_lesson),
    (v_lang_id, 'das Wochenende', null, 'die Wochenenden', 'weekend', 'Am Wochenende schlafe ich lange.', 'On the weekend I sleep in.', v_a1_id, v_lesson);

  insert into public.exercises (lesson_id, skill, type, stage, prompt, prompt_en, content, correct_answer, explanation, points, sort_order, status)
  values
  (v_lesson, 'grammar', 'explanation', 'teach', 'Grammar focus: separable verbs and telling the time', null,
    jsonb_build_object(
      'body', 'Separable verbs like "aufstehen" (to get up) split in a main clause: the prefix ("auf") detaches and moves to the very end of the sentence, while the core verb ("stehe") stays in position two -- "Ich stehe um sieben Uhr auf." Time of day is stated with "um ... Uhr" ("at ... o''clock"), and parts of the day use adverbs ending in "-s": morgens, mittags, abends.',
      'examples', jsonb_build_array(
        jsonb_build_object('de', 'Ich stehe um sieben Uhr auf.', 'en', 'I get up at seven o''clock. ("auf" moves to the end)'),
        jsonb_build_object('de', 'Wie spät ist es?', 'en', 'What time is it?'),
        jsonb_build_object('de', 'Abends lese ich gern.', 'en', 'In the evening I like to read.')
      )
    ), null, null, 0, 1, 'published'),

  (v_lesson, 'reading', 'explanation', 'demonstrate', 'Worked example: a daily routine', null,
    jsonb_build_object(
      'worked_example', E'Mein Tag\nIch stehe um sieben Uhr auf. Morgens frühstücke ich und trinke Kaffee. Ich arbeite von neun bis fünf. Abends koche ich und lese ein bisschen. Ich gehe um elf Uhr schlafen.',
      'notes', jsonb_build_array(
        '"Ich stehe ... auf" and "Ich gehe ... schlafen" both show a verb part sent to the end of the clause.',
        '"von neun bis fünf" (from nine to five) is the pattern for a time range.',
        'Each sentence anchors one part of the day: morgens, then the workday, then abends -- a simple chronological structure to reuse when writing your own.'
      )
    ), null, null, 0, 2, 'published'),

  (v_lesson, 'vocabulary', 'flashcard_set', 'teach', 'Review daily routine & time vocabulary', null,
    jsonb_build_object('vocabulary_ids', (select jsonb_agg(id) from public.vocabulary where lesson_id = v_lesson)), null, null, 5, 3, 'published'),

  (v_lesson, 'grammar', 'multiple_choice', 'guided_practice', 'Wie fragt man nach der Uhrzeit?', 'How do you ask for the time?',
    jsonb_build_object('question', 'Wie fragt man nach der Uhrzeit?', 'options', jsonb_build_array('Wie spät ist es?', 'Wie alt bist du?', 'Was kostet das?', 'Wer bist du?')),
    jsonb_build_object('index', 0), null, 10, 4, 'published'),

  (v_lesson, 'grammar', 'fill_blank', 'guided_practice', 'Komplettiere: Ich stehe um sieben Uhr ___. (aufstehen)', 'Complete the sentence: Ich stehe um sieben Uhr ___. (the separable verb "to get up")',
    jsonb_build_object('sentence', 'Ich stehe um sieben Uhr ___.', 'hint', 'aufstehen (separable verb)'),
    jsonb_build_object('accepted', jsonb_build_array('auf')),
    '"aufstehen" is a separable verb: "auf" moves to the end of the sentence -- "Ich stehe ... auf".', 10, 5, 'published'),

  (v_lesson, 'grammar', 'sentence_order', 'guided_practice', 'Bring die Wörter in die richtige Reihenfolge.', 'Put the words in the correct order.',
    jsonb_build_object('words', jsonb_build_array('Ich', 'frühstücke', 'um', 'acht', 'Uhr.')),
    jsonb_build_object('sentence', 'Ich frühstücke um acht Uhr.'), null, 10, 6, 'published'),

  (v_lesson, 'reading', 'reading_comprehension', 'independent_practice', 'Lies den Tagesablauf und beantworte die Fragen.', 'Read the daily routine and answer the questions.',
    jsonb_build_object(
      'passage', E'Mein Tag\nIch stehe um sieben Uhr auf. Morgens frühstücke ich und trinke Kaffee. Ich arbeite von neun bis fünf. Abends koche ich und lese ein bisschen. Ich gehe um elf Uhr schlafen.',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Um wie viel Uhr steht die Person auf?', 'options', jsonb_build_array('sieben Uhr', 'neun Uhr', 'elf Uhr'), 'answerIndex', 0),
        jsonb_build_object('q', 'Was macht die Person abends?', 'options', jsonb_build_array('arbeiten', 'frühstücken', 'kochen und lesen'), 'answerIndex', 2)
      )
    ), null, null, 15, 7, 'published'),

  (v_lesson, 'listening', 'listening_comprehension', 'independent_practice', 'Hör zu und beantworte die Fragen zum Tagesablauf.', 'Listen and answer the questions about the daily routine.',
    jsonb_build_object(
      'transcript', 'Ich stehe jeden Tag um sechs Uhr auf. Mittags esse ich zu Hause. Am Wochenende schlafe ich länger, bis neun Uhr.',
      'ttsLang', 'de-DE',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Um wie viel Uhr steht die Person normalerweise auf?', 'options', jsonb_build_array('sechs Uhr', 'neun Uhr', 'acht Uhr'), 'answerIndex', 0),
        jsonb_build_object('q', 'Bis wann schläft sie am Wochenende?', 'options', jsonb_build_array('sechs Uhr', 'neun Uhr'), 'answerIndex', 1)
      )
    ), null, null, 10, 8, 'published'),

  (v_lesson, 'writing', 'writing_prompt', 'assessment', 'Schreib 4-5 Sätze über deinen Tagesablauf.', 'Write 4-5 sentences about your daily routine.',
    jsonb_build_object(
      'instructions', 'Write 4-5 sentences describing your typical daily routine: when you get up, eat, work or study, and go to sleep.',
      'referenceAnswer', 'Ich stehe um sieben Uhr auf. Morgens frühstücke ich. Ich lerne von neun bis zwölf Uhr Deutsch. Abends lese ich. Ich gehe um elf Uhr schlafen.',
      'rubric', jsonb_build_array('Uses at least one separable verb (aufstehen/schlafen gehen)', 'Includes at least two specific times with "um ... Uhr"', 'At least 4 complete sentences')
    ), null, null, 15, 9, 'published'),

  (v_lesson, 'speaking', 'speaking_prompt', 'assessment', 'Sprich: Beschreibe deinen typischen Tag.', 'Speak: describe your typical day.',
    jsonb_build_object(
      'instructions', 'Speak aloud (or with a partner): describe your typical day from morning to night, including at least three specific times.',
      'modelDialogue', E'A: Wie sieht dein Tag aus?\nB: Ich stehe um ... Uhr auf. Dann ... . Abends ... .',
      'modelDialogueEn', E'A: What does your day look like?\nB: I get up at ... o''clock. Then ... . In the evening ... .',
      'rubric', jsonb_build_array('Uses separable verbs correctly (verb at the end)', 'States at least three specific times', 'Logical order: morning to evening')
    ), null, null, 15, 10, 'published');

  insert into public.curriculum_resources (lesson_id, title, url, provider, description, resource_type) values
  (v_lesson, 'Nicos Weg A1 - Tagesablauf und Uhrzeit', 'https://learngerman.dw.com/de/nicos-weg/c-36519697', 'DW Nicos Weg', 'Related free episodes on daily routines and telling the time.', 'video'),
  (v_lesson, 'Easy German - a day in the life', 'https://www.youtube.com/@EasyGerman', 'Easy German', 'Native speaker interviews about daily routines, with subtitles.', 'video');

  -- -------------------------------------------------------------------
  -- A revision & assessment entry for week 4, as a worked example of the
  -- assessment system (question bank + scoring weights from the PRD).
  -- -------------------------------------------------------------------
  insert into public.assessments (cefr_level_id, title, week_number, status, assessment_type, recommended_after_week)
  values (v_a1_id, 'Week 1-4 Checkpoint: Greetings, Origins, Numbers, Food', 4, 'published', 'checkpoint', 4)
  returning id into v_ex; -- reuse v_ex as assessment id holder

  insert into public.assessment_questions (assessment_id, skill, prompt, prompt_en, content, correct_answer, max_score, grading_mode, rubric, sort_order)
  values
  (v_ex, 'grammar', 'Wie sagt man "Hello" (informal) auf Deutsch?', 'How do you say "Hello" (informal) in German?',
    jsonb_build_object('options', jsonb_build_array('Hallo', 'Tschüss', 'Bitte')), jsonb_build_object('index', 0), 2, 'auto', null, 1),
  (v_ex, 'vocabulary', 'Was bedeutet "kommen aus"?', 'What does "kommen aus" mean?',
    jsonb_build_object('options', jsonb_build_array('to live in', 'to come from', 'to speak')), jsonb_build_object('index', 1), 2, 'auto', null, 2),
  (v_ex, 'grammar', 'Komplettiere: Ich ___ zwanzig Jahre alt.', 'Complete: Ich ___ zwanzig Jahre alt. (the verb "to be")',
    jsonb_build_object('sentence', 'Ich ___ zwanzig Jahre alt.'), jsonb_build_object('accepted', jsonb_build_array('bin')), 3, 'auto', null, 3),
  (v_ex, 'reading', 'Lies: "Ich möchte einen Kaffee, bitte." Was möchte die Person?', 'Read: "Ich möchte einen Kaffee, bitte." What does the person want?',
    jsonb_build_object('options', jsonb_build_array('Tee', 'Kaffee', 'Wasser')), jsonb_build_object('index', 1), 3, 'auto', null, 4),
  (v_ex, 'writing', 'Schreib 2-3 Sätze: Stelle dich vor und sag, woher du kommst.', 'Write 2-3 sentences: introduce yourself and say where you are from.',
    '{}'::jsonb, null, 10, 'self', 'Includes name (heißen/sein), origin (kommen aus), at least 2 complete sentences.', 5),
  (v_ex, 'speaking', 'Sprich 30 Sekunden: Bestelle etwas zu essen und trinken im Café.', 'Speak for 30 seconds: order something to eat and drink at a cafe.',
    '{}'::jsonb, null, 15, 'self', 'Uses "möchten", names 2+ items, polite phrasing (bitte/danke).', 6);

  -- -------------------------------------------------------------------
  -- A low-stakes "practice" assessment covering only weeks 1-2, so a
  -- beginner has a concrete, lower-pressure example of the "practice" type
  -- distinct from the formal "checkpoint" above -- see docs/CURRICULUM.md.
  -- -------------------------------------------------------------------
  insert into public.assessments (cefr_level_id, title, week_number, status, assessment_type, recommended_after_week)
  values (v_a1_id, 'Practice: Greetings & Introductions', 2, 'published', 'practice', 2)
  returning id into v_ex2;

  insert into public.assessment_questions (assessment_id, skill, prompt, prompt_en, content, correct_answer, max_score, grading_mode, rubric, sort_order)
  values
  (v_ex2, 'vocabulary', 'Wie sagt man "Goodbye" auf Deutsch?', 'How do you say "Goodbye" in German?',
    jsonb_build_object('options', jsonb_build_array('Hallo', 'Tschüss', 'Danke')), jsonb_build_object('index', 1), 2, 'auto', null, 1),
  (v_ex2, 'grammar', 'Komplettiere: Ich ___ Lena. (heißen)', 'Complete: Ich ___ Lena. (the verb "to be called")',
    jsonb_build_object('sentence', 'Ich ___ Lena.'), jsonb_build_object('accepted', jsonb_build_array('heiße')), 2, 'auto', null, 2),
  (v_ex2, 'grammar', 'Was bedeutet "die Sprache"?', 'What does "die Sprache" mean?',
    jsonb_build_object('options', jsonb_build_array('the country', 'the language', 'the name')), jsonb_build_object('index', 1), 2, 'auto', null, 3),
  (v_ex2, 'vocabulary', 'Welches Verb passt zu "aus Bangladesch"?', 'Which verb pairs with "aus Bangladesch" (from Bangladesh)?',
    jsonb_build_object('options', jsonb_build_array('kommen', 'wohnen', 'sprechen')), jsonb_build_object('index', 0), 2, 'auto', null, 4),
  (v_ex2, 'speaking', 'Sprich 20 Sekunden: Sag deinen Namen und woher du kommst.', 'Speak for 20 seconds: say your name and where you are from.',
    '{}'::jsonb, null, 10, 'self', 'Uses "heißen" or "sein" for name, "kommen aus" for origin, clear pronunciation.', 5);

  -- -------------------------------------------------------------------
  -- General resource library (not tied to a single lesson)
  -- -------------------------------------------------------------------
  insert into public.curriculum_resources (lesson_id, title, url, provider, description, resource_type) values
  (null, 'DW Nicos Weg - full A1-B1 course', 'https://learngerman.dw.com/de/nicos-weg/c-36519697', 'DW Nicos Weg', 'Free complete German course from Deutsche Welle, A1 to B1.', 'video'),
  (null, 'Goethe-Institut - learn German', 'https://www.goethe.de/en/spr/kur.html', 'Goethe-Institut', 'Official German cultural institute: courses, exams, practice material.', 'external_link'),
  (null, 'VHS-Lernportal', 'https://www.vhs-lernportal.de/', 'VHS-Lernportal', 'Free German course portal run by German adult education centres (Volkshochschulen).', 'external_link'),
  (null, 'Easy German (YouTube)', 'https://www.youtube.com/@EasyGerman', 'Easy German', 'Street-interview videos with native speakers, subtitled for learners.', 'video'),
  (null, 'Netzwerk neu (Klett)', 'https://www.klett-sprachen.de/netzwerk-neu/', 'Netzwerk neu', 'Popular A1-B1 German textbook series by Klett.', 'external_link'),
  (null, 'LEO German-English dictionary', 'https://dict.leo.org/german-english/', 'LEO Dictionary', 'Free online bilingual dictionary with example sentences.', 'dictionary'),
  (null, 'PONS German-English dictionary', 'https://en.pons.com/translate/german-english', 'PONS', 'Free online bilingual dictionary with audio pronunciation.', 'dictionary'),
  (null, 'dwds.de - German monolingual dictionary', 'https://www.dwds.de/', 'DWDS', 'Free monolingual German dictionary with usage examples, useful from A2/B1 onward.', 'dictionary');

end $$;
