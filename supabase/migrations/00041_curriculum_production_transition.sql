-- Production curriculum transition (source-code review, 2026-12-20): most
-- of this session's redesigned curriculum -- the competency framework,
-- competency_prerequisites, grammar_patterns, the Learn-the-Basics /
-- Put-It-Into-Practice lesson split, and the new checkpoint/practice
-- assessments -- lives in `supabase/seed.sql`. Per docs/DEPLOYMENT.md,
-- the GitHub-triggered automatic deploy runs `supabase db push --remote`
-- (migrations only) and never runs seed.sql; seeding a hosted project is
-- a separate, one-time, manual step. The hosted project here was already
-- seeded once, before this redesign existed, and now has real learner
-- accounts/progress on top of the *original* pre-redesign curriculum. Any
-- later re-run of seed.sql's full `--include-seed --remote` step against
-- that database would be destructive-by-duplication (seed.sql has no
-- natural key for the course/module/lesson/exercise block, only a single
-- "does a course with this exact title already exist" guard that skips
-- the *entire* block, old or new content alike, once tripped) and is not
-- how this file works at all -- it is a normal schema-only migration, so
-- defining this function changes no data by itself, on any database.
--
-- This migration defines `public.apply_curriculum_transition()`: a
-- SECURITY DEFINER function, idempotent and safe to invoke more than
-- once, that upgrades an *existing* A1 course from the pre-redesign shape
-- to the redesigned one in place:
--   * finds the existing course by its `cefr_level_id` (there is only
--     ever one A1 course), not by exact title match -- the previous
--     seed.sql guard's title string ('A1 Foundations') does not match
--     this course's actual pre-redesign title ('A1 Foundations -
--     16-Week Plan', renamed by this session's calendar-de-emphasis
--     work, which -- like everything else below -- only ever reached
--     this project's local dev database, never the hosted one);
--   * corrects the course's title/description to the current canonical
--     values in place (same row id, so every FK into `courses` is
--     untouched);
--   * adds the week-17 module ("Free time, hobbies and preferences") and
--     its full lesson/vocabulary/exercise content if missing -- this is
--     the one unit that postdates the original 16-week plan and so does
--     not exist in the pre-redesign hosted database at all;
--   * for each of weeks 2-16: if the module still has its original
--     single lesson, splits it into the two mastery-gated micro-lessons
--     ("Learn the Basics" / "Put It Into Practice") *in place* --
--     the original lesson row keeps its id (so `lesson_progress`,
--     `vocabulary.lesson_id` and every flashcard reference stay valid)
--     and only gets re-titled/re-tagged; a new row is inserted for the
--     second half, and the later exercises (by `sort_order`, matching
--     exactly how this session's seed.sql content is split) are
--     repointed to it by `exercise_id`, which every attempt/mastery
--     table keys on -- not `lesson_id` -- so no attempt history is
--     orphaned by the repoint;
--   * if a module already has two lessons (already transitioned, or a
--     database seeded fresh from the current seed.sql), only touches up
--     title/description/skill_focus/estimated_minutes to the canonical
--     values, so a second run (or a run against an already-current
--     database) is a true no-op rather than an error;
--   * (re-)tags every evidence-bearing exercise with its competencies
--     and grammar patterns, and adds the three checkpoint assessments
--     and one practice assessment this session's content audit found
--     missing -- all via `on conflict do nothing` / existence checks, so
--     nothing here can be duplicated by a second run either.
--
-- Deliberately NOT done here: touching any learner-owned table
-- (enrollments, lesson_progress, exercise_attempts, flashcards,
-- flashcard_reviews, mistake_logs, competency_progress,
-- assessment_attempts, group membership, ...). Nothing in this function
-- deletes or truncates anything; the only non-additive statements are
-- the course-title correction and the per-lesson title/content
-- touch-ups, both scoped to curriculum *content* rows, never to a row a
-- learner owns.
--
-- This migration only *defines* the function (ordinary schema change,
-- applied automatically like every other migration). Per the governing
-- instruction for this task, `select public.apply_curriculum_transition();`
-- itself is NOT run against the hosted project here -- see
-- docs/DEPLOYMENT.md's "Applying the curriculum transition to an
-- existing (hosted) database" section for the documented, approval-
-- gated procedure and its acceptance checks.

create or replace function public.apply_curriculum_transition()
returns void
language plpgsql
security definer
set search_path = public
as $func$
declare
  v_a1_id uuid;
  v_lang_id uuid;
  v_course_id uuid;
  v_week17_mod uuid;
  v_module_id uuid;
  v_lesson_count int;
  v_lesson1_id uuid;
  v_lesson2_id uuid;
  v_lesson uuid;
  v_week record;
  v_assessment_id uuid;
begin
  select id into v_a1_id from public.cefr_levels where code = 'A1';
  if v_a1_id is null then
    raise notice 'apply_curriculum_transition: no A1 cefr_level row exists -- nothing to transition.';
    return;
  end if;

  select id into v_lang_id from public.languages where code = 'de';

  select id into v_course_id from public.courses
    where cefr_level_id = v_a1_id
    order by sort_order
    limit 1;

  if v_course_id is null then
    raise notice 'apply_curriculum_transition: no existing A1 course found -- nothing to transition. A fresh/never-seeded database gets its curriculum from supabase/seed.sql instead.';
    return;
  end if;

  -- -------------------------------------------------------------------
  -- Course title/description: correct in place, same row id.
  -- -------------------------------------------------------------------
  update public.courses set
    title = 'A1 Foundations',
    description = 'An original study plan covering practical A1 German for everyday communication, organized into thematic units you work through at your own pace. Completing it is a planning milestone, not an official CEFR certificate.'
  where id = v_course_id;

  -- -------------------------------------------------------------------
  -- The 27-item CEFR A1 competency map, its prerequisite edges, and the
  -- 16 grammar patterns (docs/A1_SYLLABUS.md Section 2;
  -- docs/EDUCATIONAL_ARCHITECTURE.md Section 3) -- genuinely missing on a
  -- pre-redesign hosted database (00035/00040 added their tables, but
  -- seed.sql, the only place these rows are populated, has never run
  -- against hosted since). Identical content to seed.sql's own upserts
  -- above the course guard; copied here, not called from there, because
  -- this function must also work standalone against a database seed.sql
  -- is never run against. `on conflict` makes every one of these safe to
  -- re-run, exactly as in seed.sql.
  -- -------------------------------------------------------------------
  insert into public.competencies (cefr_level_id, code, mode, title, description, sort_order) values
    (v_a1_id, 'L1', 'listening', 'Understand simple spoken instructions/questions', 'Understand very simple instructions and questions when spoken slowly and clearly (names, numbers, times, places).', 1),
    (v_a1_id, 'L2', 'listening', 'Understand numbers, prices, dates, times aloud', 'Understand basic numbers, prices, dates and times stated aloud.', 2),
    (v_a1_id, 'L3', 'listening', 'Follow simple spoken directions', 'Follow short, simple spoken directions.', 3),
    (v_a1_id, 'L4', 'listening', 'Understand the gist of a short spoken exchange', 'Understand the gist of a short, simple spoken exchange on a familiar topic (greetings, shopping, ordering, transport, appointments).', 4),
    (v_a1_id, 'R1', 'reading', 'Understand simple written signs and notices', 'Understand familiar names, words and very simple sentences, e.g. on notices, signs, menus and timetables.', 5),
    (v_a1_id, 'R2', 'reading', 'Understand a short personal message', 'Understand short, simple personal messages (a text message, a short email, a postcard).', 6),
    (v_a1_id, 'R3', 'reading', 'Pick out specific information from a short text', 'Pick out specific information (a time, a price, a place) from a short practical text.', 7),
    (v_a1_id, 'R4', 'reading', 'Follow short written instructions/directions', 'Follow short, simple written instructions or directions (e.g. to go from X to Y, or for using a device, a simple recipe, or a safety/dosage notice).', 8),
    (v_a1_id, 'SI1', 'spoken_interaction', 'Introduce self and others', 'Introduce self and others; greet and take leave appropriately for formality.', 9),
    (v_a1_id, 'SI2', 'spoken_interaction', 'Ask/answer simple personal questions', 'Ask and answer simple personal questions (name, origin, age, where one lives, family, job).', 10),
    (v_a1_id, 'SI3', 'spoken_interaction', 'Make simple purchases and requests', 'Make simple purchases and requests, including asking the price and handling money/quantities.', 11),
    (v_a1_id, 'SI4', 'spoken_interaction', 'Ask for and understand directions', 'Ask for and understand simple directions.', 12),
    (v_a1_id, 'SI5', 'spoken_interaction', 'Make or change a simple appointment', 'Make, confirm or change a simple appointment.', 13),
    (v_a1_id, 'SI6', 'spoken_interaction', 'Handle a simple transactional exchange', 'Handle a simple transactional exchange in a shop, cafe, pharmacy, or on public transport.', 14),
    (v_a1_id, 'SI7', 'spoken_interaction', 'Use basic repair strategies', 'Use basic repair strategies when communication breaks down ("Wie bitte?", "Koennen Sie das bitte wiederholen?", "Ich verstehe das nicht", "Koennen Sie das buchstabieren?").', 15),
    (v_a1_id, 'SI8', 'spoken_interaction', 'Use correct formality register', 'Use the correct formality register (du/Sie) for the social situation.', 16),
    (v_a1_id, 'SI9', 'spoken_interaction', 'Express and ask about likes/dislikes', 'Express and ask about likes and dislikes (food, sports, free-time activities) in a short informal exchange.', 17),
    (v_a1_id, 'SP1', 'spoken_production', 'Describe home and where one lives', 'Describe where one lives and one''s home in a few simple sentences.', 18),
    (v_a1_id, 'SP2', 'spoken_production', 'Describe people one knows', 'Describe people one knows (family, friends) in simple terms.', 19),
    (v_a1_id, 'SP3', 'spoken_production', 'Describe one''s daily routine', 'Describe one''s daily routine.', 20),
    (v_a1_id, 'SP4', 'spoken_production', 'Talk about job, studies or field', 'Talk about one''s job, studies, or field, in simple terms.', 21),
    (v_a1_id, 'SP5', 'spoken_production', 'Talk about a simple past event', 'Talk about a simple past event or experience using basic past-tense forms.', 22),
    (v_a1_id, 'SP6', 'spoken_production', 'Describe feelings and health needs', 'Describe how one feels and simple health needs.', 23),
    (v_a1_id, 'W1', 'writing', 'Fill in a form with personal details', 'Fill in a form with personal details.', 24),
    (v_a1_id, 'W2', 'writing', 'Write a short personal message', 'Write a short, simple personal message (e.g. introducing oneself, a short note).', 25),
    (v_a1_id, 'W3', 'writing', 'Write a short formal message', 'Write a short, simple formal message (e.g. requesting an appointment, a brief job application) using correct opening/closing conventions.', 26),
    (v_a1_id, 'W4', 'writing', 'Write connected sentences with a connector', 'Write a few connected sentences about a routine, a person, or a past event, using at least one connector.', 27)
  on conflict (code) do update set
    cefr_level_id = excluded.cefr_level_id,
    mode = excluded.mode,
    title = excluded.title,
    description = excluded.description,
    sort_order = excluded.sort_order;

  insert into public.competency_prerequisites (competency_id, prerequisite_id)
  select dep.id, prereq.id
  from (values
    ('SI2', 'SI1'), ('W1', 'SI1'),
    ('SI3', 'L2'), ('SI6', 'SI3'),
    ('SI4', 'L3'), ('R4', 'L3'),
    ('R3', 'L2'), ('SI5', 'L2'),
    ('SP2', 'SI2'), ('SP3', 'L2'), ('SP4', 'SI2'), ('SP5', 'SP3'),
    ('SP1', 'SI2'), ('SP6', 'SP2'),
    ('W2', 'SI2'), ('W3', 'SI5'), ('W3', 'SI8'),
    ('W4', 'SP3'), ('W4', 'W2'),
    ('L4', 'L1'),
    ('SI9', 'SI2')
  ) as pairs(dep_code, prereq_code)
  join public.competencies dep on dep.code = pairs.dep_code
  join public.competencies prereq on prereq.code = pairs.prereq_code
  on conflict (competency_id, prerequisite_id) do nothing;

  insert into public.grammar_patterns (cefr_level_id, code, title, description, example_de, example_en, sort_order) values
    (v_a1_id, 'GP1', '"heißen" vs. "sein", and W-questions', 'Use "heißen" to state your name and "sein" for most other identity statements; ask an open question with a W-word (wie, was, woher) directly followed by the verb.', 'Ich heiße Anna. Wie heißt du?', 'My name is Anna. What''s your name?', 1),
    (v_a1_id, 'GP2', '"kommen aus" and "sprechen"', '"kommen aus" + a country names your origin; "sprechen" + a language names what you speak. Both conjugate regularly for ich/du/er/sie/es.', 'Ich komme aus Bangladesch und spreche Bangla und Deutsch.', 'I come from Bangladesh and speak Bangla and German.', 2),
    (v_a1_id, 'GP3', 'Age with "sein", and numbers 0-21', 'State your age with "sein" + a number + "Jahre alt" -- never with "haben", which is the mistake English speakers often make.', 'Ich bin zwanzig Jahre alt.', 'I am twenty years old.', 3),
    (v_a1_id, 'GP4', '"möchten" and polite ordering', '"möchten" (would like) is the polite way to order or request something: ich möchte / du möchtest / er möchte, followed by the thing wanted in the accusative.', 'Ich möchte einen Kaffee, bitte.', 'I would like a coffee, please.', 4),
    (v_a1_id, 'GP5', '"kosten" vs. "bezahlen"', '"kosten" (to cost) takes the thing itself as its subject; "bezahlen" (to pay) takes the payer as its subject. The two are not interchangeable.', 'Der Kaffee kostet drei Euro. Ich bezahle mit Karte.', 'The coffee costs three euros. I''m paying by card.', 5),
    (v_a1_id, 'GP6', 'Separable verbs, and sequencing a routine', 'A separable verb (aufstehen, anfangen) splits: its prefix moves to the very end of a simple present-tense clause, after any time or sequencing adverb.', 'Ich stehe um sieben Uhr auf. Zuerst dusche ich, dann frühstücke ich.', 'I get up at seven o''clock. First I shower, then I have breakfast.', 6),
    (v_a1_id, 'GP7', 'The formal imperative, and "zum"/"zur"', 'The formal imperative puts "Sie" directly after the verb ("Gehen Sie..."). "zum" (zu + dem) and "zur" (zu + der) contract "to the" for a masculine/neuter vs. a feminine destination.', 'Gehen Sie geradeaus und dann links zur Bank.', 'Go straight ahead and then left to the bank.', 7),
    (v_a1_id, 'GP8', '"müssen", and separable transport verbs', '"müssen" (must) sends the main verb to the very end as a bare infinitive; separable transport verbs (einsteigen, aussteigen, umsteigen) follow the same split-prefix rule as GP6.', 'Ich muss am Hauptbahnhof umsteigen.', 'I have to change trains at the main station.', 8),
    (v_a1_id, 'GP9', 'Possessive articles, and "haben" + accusative', 'Possessive articles (mein/dein/sein/ihr) agree with the noun they describe, not with the owner; after "haben", an indefinite article before a masculine noun shifts to its accusative form (ein -> einen).', 'Ich habe einen Bruder und eine Schwester.', 'I have a brother and a sister.', 9),
    (v_a1_id, 'GP10', '"es gibt", and predicative adjectives', '"es gibt" (there is/are) + accusative introduces what exists somewhere, singular or plural alike; a predicative adjective after "sein" (klein, hell) never takes an ending.', 'Es gibt eine Küche. Die Wohnung ist klein, aber hell.', 'There is a kitchen. The apartment is small but bright.', 10),
    (v_a1_id, 'GP11', 'Modal verbs "können" and "wollen"', '"können" (can) and "wollen" (want to) conjugate irregularly in the singular (ich kann/will, du kannst/willst) and, like every modal verb, push the main verb to the end as a bare infinitive.', 'Können Sie am Montag? Ich will einen Termin machen.', 'Can you on Monday? I want to make an appointment.', 11),
    (v_a1_id, 'GP12', '"weh tun", and reflexive "sich fühlen"', '"weh tun" takes a dative pronoun with the body part as its grammatical subject ("mir tut der Kopf weh"); "sich fühlen" is reflexive and needs a pronoun matching the subject (ich fühle mich, du fühlst dich).', 'Mein Kopf tut weh. Ich fühle mich nicht gut.', 'My head hurts. I don''t feel well.', 12),
    (v_a1_id, 'GP13', 'Professions without an article', 'German drops the indefinite article before an unmodified profession after "sein"/"arbeiten als" ("Ich bin Lehrerin", never "eine Lehrerin"); "studieren" (a subject), "lernen" (a skill/language) and "arbeiten als" (a role) are not interchangeable.', 'Ich bin Lehrerin von Beruf. Ich studiere Informatik.', 'I am a teacher by profession. I study computer science.', 13),
    (v_a1_id, 'GP14', '"seit" + dative, and formal letter structure', '"seit" (since/for) always takes the dative, for a state that began in the past and still holds now; a formal letter/email opens with "Sehr geehrte(r)..." and closes with "Mit freundlichen Grüßen".', 'Ich arbeite seit drei Jahren hier. Mit freundlichen Grüßen,', 'I have been working here for three years. Kind regards,', 14),
    (v_a1_id, 'GP15', 'The Perfekt tense', 'The normal spoken-German past tense: a conjugated "haben" or "sein" plus a Partizip II at the very end of the clause. Most verbs take "haben"; verbs of motion or change of state (gehen, fahren) take "sein".', 'Ich habe einen Film gesehen. Ich bin zur Bank gegangen.', 'I watched a film. I went to the bank.', 15),
    (v_a1_id, 'GP16', '"mögen" vs. "gern"/"lieber"/"am liebsten"', '"mögen" (to like) takes a direct object noun; liking an activity instead uses a verb + "gern" (intensified by the comparative "lieber" and superlative "am liebsten"), never "mögen" + a verb.', 'Ich mag Fußball. Ich spiele gern Fußball, aber ich schwimme lieber.', 'I like football. I like playing football, but I prefer swimming.', 16)
  on conflict (code) do update set
    cefr_level_id = excluded.cefr_level_id,
    title = excluded.title,
    description = excluded.description,
    example_de = excluded.example_de,
    example_en = excluded.example_en,
    sort_order = excluded.sort_order;

  -- -------------------------------------------------------------------
  -- Weeks 1-16 module titles/descriptions: idempotent touch-up only.
  -- -------------------------------------------------------------------
  update public.modules m set
    title = w.title,
    description = w.description
  from (values
    (1, 'Greetings and introductions', 'An A1 unit on greetings and introductions: vocabulary, grammar, reading, listening, writing and speaking.'),
    (2, 'Countries and languages', 'An A1 unit on countries and languages: vocabulary, grammar, reading, listening, writing and speaking.'),
    (3, 'Numbers and personal information', 'An A1 unit on numbers and personal information: vocabulary, grammar, reading, listening, writing and speaking.'),
    (4, 'Food, drinks and ordering', 'An A1 unit on food, drinks and ordering: vocabulary, grammar, reading, listening, writing and speaking.'),
    (5, 'Shopping and prices', 'An A1 unit on shopping and prices: vocabulary, grammar, reading, listening, writing and speaking.'),
    (6, 'Daily routines and time', 'An A1 unit on daily routines and time: vocabulary, grammar, reading, listening, writing and speaking.'),
    (7, 'Directions and city navigation', 'An A1 unit on directions and city navigation: vocabulary, grammar, reading, listening, writing and speaking.'),
    (8, 'Public transportation', 'An A1 unit on public transportation: vocabulary, grammar, reading, listening, writing and speaking.'),
    (9, 'Family and social communication', 'An A1 unit on family and social communication: vocabulary, grammar, reading, listening, writing and speaking.'),
    (10, 'Housing and accommodation', 'An A1 unit on housing and accommodation: vocabulary, grammar, reading, listening, writing and speaking.'),
    (11, 'Appointments', 'An A1 unit on appointments: vocabulary, grammar, reading, listening, writing and speaking.'),
    (12, 'Everyday needs and health-related vocabulary', 'An A1 unit on everyday needs and health-related vocabulary: vocabulary, grammar, reading, listening, writing and speaking.'),
    (13, 'Education and professions', 'An A1 unit on education and professions: vocabulary, grammar, reading, listening, writing and speaking.'),
    (14, 'Employment communication', 'An A1 unit on employment communication: vocabulary, grammar, reading, listening, writing and speaking.'),
    (15, 'Past experiences', 'An A1 unit on past experiences: vocabulary, grammar, reading, listening, writing and speaking.'),
    (16, 'Revision and assessment', 'An A1 unit on revision and assessment: vocabulary, grammar, reading, listening, writing and speaking.')
  ) as w(week_number, title, description)
  where m.course_id = v_course_id and m.week_number = w.week_number;

  -- -------------------------------------------------------------------
  -- Week 17 ("Free time, hobbies and preferences"): add the module and
  -- its full content only if it does not exist yet -- this unit postdates
  -- the original 16-week plan, so a pre-redesign hosted database has no
  -- trace of it at all.
  -- -------------------------------------------------------------------
  insert into public.modules (course_id, title, description, week_number, sort_order, status)
    select v_course_id, 'Free time, hobbies and preferences',
      'A new unit covering free-time activities and expressing likes and dislikes -- competency SI9, not part of the original 16-week plan.',
      17, 17, 'published'
    where not exists (
      select 1 from public.modules where course_id = v_course_id and week_number = 17
    )
    returning id into v_week17_mod;

  if v_week17_mod is not null then
    insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
      values (v_week17_mod, 'Hobbies and Preferences: Learn the Basics (Part 1 of 2)',
        'Learn "mögen" vs. "gern"/"lieber"/"am liebsten", and "Lieblings-" compounds.',
        array['vocabulary','grammar'], 1, 'published', 15)
      returning id into v_lesson;

    insert into public.vocabulary (language_id, german_word, article, plural_form, english_meaning, example_sentence_de, example_sentence_en, cefr_level_id, lesson_id)
      values
      (v_lang_id, 'das Hobby', 'das', 'die Hobbys', 'hobby', 'Mein Hobby ist Fußball.', 'My hobby is football.', v_a1_id, v_lesson),
      (v_lang_id, 'die Freizeit', 'die', null, 'free time', 'Was machst du in deiner Freizeit?', 'What do you do in your free time?', v_a1_id, v_lesson),
      (v_lang_id, 'mögen', null, null, 'to like', 'Ich mag Fußball. Magst du Fußball auch?', 'I like football. Do you like football too?', v_a1_id, v_lesson),
      (v_lang_id, 'gern', null, null, 'gladly / to like doing (with a verb)', 'Ich lese gern.', 'I like reading.', v_a1_id, v_lesson),
      (v_lang_id, 'lieber', null, null, 'rather / to prefer doing (with a verb)', 'Ich spiele lieber Tennis als Fußball.', 'I prefer playing tennis to football.', v_a1_id, v_lesson),
      (v_lang_id, 'am liebsten', null, null, 'most of all / favorite thing to do', 'Am liebsten höre ich Musik.', 'Listening to music is my favorite thing to do.', v_a1_id, v_lesson),
      (v_lang_id, 'das Lieblingshobby', 'das', 'die Lieblingshobbys', 'favorite hobby ("Lieblings-" + noun)', 'Mein Lieblingshobby ist Schwimmen.', 'My favorite hobby is swimming.', v_a1_id, v_lesson),
      (v_lang_id, 'lesen', null, null, 'to read', 'Ich lese jeden Abend ein Buch.', 'I read a book every evening.', v_a1_id, v_lesson),
      (v_lang_id, 'schwimmen', null, null, 'to swim', 'Wir schwimmen im Sommer oft.', 'We often swim in the summer.', v_a1_id, v_lesson),
      (v_lang_id, 'wandern', null, null, 'to hike', 'Am Wochenende wandere ich gern.', 'On weekends I like to go hiking.', v_a1_id, v_lesson),
      (v_lang_id, 'Musik hören', null, null, 'to listen to music', 'Ich höre gern klassische Musik.', 'I like listening to classical music.', v_a1_id, v_lesson),
      (v_lang_id, 'Sport treiben', null, null, 'to do sports / exercise', 'Er treibt dreimal pro Woche Sport.', 'He does sports three times a week.', v_a1_id, v_lesson);

    insert into public.exercises (lesson_id, skill, type, stage, prompt, prompt_en, content, correct_answer, explanation, points, sort_order, status)
    values
    (v_lesson, 'grammar', 'explanation', 'teach', 'Grammar focus: "mögen" vs. "gern"/"lieber"/"am liebsten"', null,
      jsonb_build_object(
        'body', '"mögen" is a real verb that conjugates (ich mag, du magst, er/sie/es mag, wir mögen, ihr mögt, sie/Sie mögen) and takes a noun directly: "Ich mag Musik." "gern", "lieber" and "am liebsten" are invariable adverbs that attach to a different verb instead of replacing it: "Ich lese gern" (I like reading), not "Ich mag lesen." "lieber" compares two things ("Ich spiele lieber Tennis als Fußball" -- I prefer tennis to football) and "am liebsten" picks a favorite out of everything ("Am liebsten lese ich" -- reading is my favorite thing to do). The pattern gern -> lieber -> am liebsten is an irregular comparative/superlative, worth memorizing as a set.',
        'examples', jsonb_build_array(
          jsonb_build_object('de', 'Ich mag Fußball.', 'en', '"mögen" + noun: I like football.'),
          jsonb_build_object('de', 'Ich spiele gern Fußball.', 'en', '"gern" + verb: I like playing football.'),
          jsonb_build_object('de', 'Am liebsten spiele ich Fußball.', 'en', '"am liebsten" + verb: playing football is my favorite thing to do.')
        )
      ), null, null, 0, 1, 'published'),

    (v_lesson, 'reading', 'explanation', 'demonstrate', 'Worked example: exchanging likes and dislikes', null,
      jsonb_build_object(
        'worked_example', E'Lena: Was machst du gern in deiner Freizeit?\nOmar: Ich lese gern, und ich schwimme auch gern. Magst du Sport?\nLena: Ja, ich mag Sport, aber ich spiele lieber Tennis als Fußball. Und du?\nOmar: Am liebsten wandere ich am Wochenende. Fußball mag ich nicht so.\nLena: Das verstehe ich -- jeder hat andere Lieblingshobbys!',
        'notes', jsonb_build_array(
          'Omar answers with "gern" twice, attached to two different verbs (lesen, schwimmen) -- a direct, informal exchange of likes, exactly the kind SI9 describes.',
          'Lena uses "lieber" to compare two specific activities rather than just listing them.',
          '"Fußball mag ich nicht so" puts the disliked thing first for emphasis -- a natural, common way to soften a dislike in spoken German.'
        )
      ), null, null, 0, 2, 'published'),

    (v_lesson, 'vocabulary', 'flashcard_set', 'teach', 'Review today''s free-time vocabulary', null,
      jsonb_build_object('vocabulary_ids', (select jsonb_agg(id) from public.vocabulary where lesson_id = v_lesson)),
      null, null, 5, 3, 'published'),

    (v_lesson, 'grammar', 'multiple_choice', 'guided_practice', 'Was bedeutet "am liebsten"?', 'What does "am liebsten" mean?',
      jsonb_build_object('question', 'Was bedeutet "am liebsten"?', 'options', jsonb_build_array('favorite thing to do / most of all', 'never', 'sometimes')),
      jsonb_build_object('index', 0),
      '"am liebsten" is the superlative of "gern" -- it picks a single favorite out of everything, not just a preference between two things.', 10, 4, 'published'),

    (v_lesson, 'grammar', 'fill_blank', 'guided_practice', 'Ich spiele ___ Fußball. (to like doing -- with a verb, not "mögen")', 'Complete: I like playing football. (use the adverb form, not "mögen")',
      jsonb_build_object('sentence', 'Ich spiele ___ Fußball.', 'hint', 'gern'),
      jsonb_build_object('accepted', jsonb_build_array('gern', 'gerne')),
      '"gern" (or the equally correct "gerne") attaches to the conjugated verb "spiele" -- "mögen" would need a noun instead ("Ich mag Fußball"), not a second verb.', 10, 5, 'published'),

    (v_lesson, 'grammar', 'sentence_order', 'guided_practice', 'Bring die Wörter in die richtige Reihenfolge.', 'Put the words in the correct order.',
      jsonb_build_object('words', jsonb_build_array('Mein', 'Lieblingshobby', 'ist', 'Schwimmen.')),
      jsonb_build_object('sentence', 'Mein Lieblingshobby ist Schwimmen.'),
      '"Lieblings-" attaches directly to another noun as a compound, always capitalized as one word in German.', 10, 6, 'published');

    insert into public.curriculum_resources (lesson_id, title, url, provider, description, resource_type) values
    (v_lesson, 'Nicos Weg A1 - Freizeit und Hobbys', 'https://learngerman.dw.com/de/nicos-weg/c-36519697', 'DW Nicos Weg', 'Free beginner course covering free-time vocabulary and conversation.', 'video'),
    (v_lesson, 'Goethe-Institut A1 start German course overview', 'https://www.goethe.de/en/spr/kur/stu.html', 'Goethe-Institut', 'Official course and exam information for A1.', 'external_link');

    insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
      values (v_week17_mod, 'Hobbies and Preferences: Put It Into Practice (Part 2 of 2)',
        'Talk about free-time activities and express likes and dislikes using "mögen", "gern"/"lieber"/"am liebsten", and "Lieblings-" compounds, in a short informal exchange.',
        array['reading','listening','writing','speaking','pronunciation'], 2, 'published', 22)
      returning id into v_lesson;

    insert into public.exercises (lesson_id, skill, type, stage, prompt, prompt_en, content, correct_answer, explanation, points, sort_order, status)
    values
    (v_lesson, 'pronunciation', 'listening_comprehension', 'guided_practice', 'Hör zu: "schon" oder "schön"?', 'Listen: "schon" (already) or "schön" (beautiful/nice)?',
      jsonb_build_object(
        'transcript', 'schön',
        'ttsLang', 'de-DE',
        'questions', jsonb_build_array(
          jsonb_build_object('q', 'Welches Wort hast du gehört?', 'options', jsonb_build_array('schon (already)', 'schön (beautiful / nice)'), 'answerIndex', 1)
        )
      ), null, 'A genuine minimal-pair pronunciation drill (docs/A1_SYLLABUS.md Section 3): rounded front "ö" vs. back "o" -- a contrast beginners frequently miss since English has no "ö" sound.', 10, 7, 'published'),

    (v_lesson, 'reading', 'reading_comprehension', 'independent_practice', 'Lies den Text und beantworte die Fragen.', 'Read the text and answer the questions.',
      jsonb_build_object(
        'passage', E'Ich heiße Sofia. In meiner Freizeit lese ich sehr gern -- besonders Krimis. Ich schwimme auch gern, aber nur im Sommer. Am liebsten gehe ich am Wochenende wandern, weil ich die Natur mag. Fernsehen mag ich nicht so gern; ich finde es langweilig. Mein Lieblingshobby ist eindeutig das Wandern.',
        'questions', jsonb_build_array(
          jsonb_build_object('q', 'Was ist Sofias Lieblingshobby?', 'options', jsonb_build_array('Lesen', 'Wandern', 'Fernsehen'), 'answerIndex', 1),
          jsonb_build_object('q', 'Wann schwimmt Sofia?', 'options', jsonb_build_array('nur im Winter', 'nur im Sommer', 'jeden Tag'), 'answerIndex', 1),
          jsonb_build_object('q', 'Was mag Sofia nicht so gern?', 'options', jsonb_build_array('Lesen', 'Wandern', 'Fernsehen'), 'answerIndex', 2)
        )
      ), null, null, 15, 8, 'published'),

    (v_lesson, 'listening', 'listening_comprehension', 'independent_practice', 'Hör zu und beantworte die Fragen.', 'Listen and answer the questions.',
      jsonb_build_object(
        'transcript', 'Magst du Sport? Ja, ich mag Sport, aber ich spiele lieber Tennis als Fußball. Und in meiner Freizeit höre ich am liebsten Musik.',
        'ttsLang', 'de-DE',
        'questions', jsonb_build_array(
          jsonb_build_object('q', 'Welchen Sport spielt die Person lieber?', 'options', jsonb_build_array('Fußball', 'Tennis', 'Schwimmen'), 'answerIndex', 1),
          jsonb_build_object('q', 'Was macht die Person am liebsten in der Freizeit?', 'options', jsonb_build_array('Musik hören', 'Lesen', 'Wandern'), 'answerIndex', 0)
        )
      ), null, null, 10, 9, 'published'),

    (v_lesson, 'speaking', 'speaking_prompt', 'guided_practice', 'Partneraufgabe: Der Wochenplan (Informationslücke)', 'Partner task: the weekly plan (information gap)',
      jsonb_build_object(
        'instructions', E'A genuine information-gap task for two partners, each with different information -- neither card alone has the full picture. Choose your role below: the app will show only your own card and keep your partner''s hidden from your screen, the same way theirs hides yours. Take turns asking in German what the other person does on your missing days ("Was machst du am [Tag]?", "Magst du...?"), filling in your own blanks from their spoken answers, until both of you have a complete week written down. Then agree together on one activity you could realistically do on the same day, and say why using "lieber" or "am liebsten". Practicing alone: choose that option instead and you will see both cards, one after the other.',
        'taskType', 'information_gap',
        'partnerA', jsonb_build_object(
          'label', 'Partner A''s schedule (fill in Mittwoch and Samstag by asking Partner B)',
          'schedule', jsonb_build_object('Montag', 'Fußball spielen', 'Dienstag', 'lesen', 'Mittwoch', '? (frag Partner B)', 'Donnerstag', 'Musik hören', 'Freitag', 'schwimmen', 'Samstag', '? (frag Partner B)', 'Sonntag', 'nichts -- ich bleibe zu Hause'),
          'extra', 'Du magst Fußball nicht so gern, aber du spielst es trotzdem jede Woche mit Freunden.'
        ),
        'partnerB', jsonb_build_object(
          'label', 'Partner B''s schedule (fill in Montag and Donnerstag by asking Partner A)',
          'schedule', jsonb_build_object('Montag', '? (frag Partner A)', 'Dienstag', 'wandern', 'Mittwoch', 'kochen', 'Donnerstag', '? (frag Partner A)', 'Freitag', 'Sport treiben', 'Samstag', 'schwimmen', 'Sonntag', 'lesen'),
          'extra', 'Dein Lieblingshobby ist Schwimmen, und du schwimmst am liebsten samstags.'
        ),
        'sharedGoal', 'Find one day this week where you could realistically do the same activity together, and say which one and why, using "lieber" or "am liebsten".',
        'modelDialogue', E'A: Was machst du am Mittwoch?\nB: Am Mittwoch koche ich. Und am Montag -- was machst du?\nA: Am Montag spiele ich Fußball, aber nicht so gern. Magst du Fußball?\nB: Nein, nicht so gern. Ich schwimme lieber. Am Samstag schwimme ich am liebsten.\nA: Ich schwimme auch am Freitag! Vielleicht können wir am Samstag zusammen schwimmen.',
        'modelDialogueEn', E'A: What do you do on Wednesday?\nB: On Wednesday I cook. And on Monday -- what do you do?\nA: On Monday I play football, but not that gladly. Do you like football?\nB: No, not really. I''d rather swim. On Saturday swimming is my favorite.\nA: I swim on Friday too! Maybe we could swim together on Saturday.',
        'rubric', jsonb_build_array('Asks at least two genuine information-seeking questions rather than guessing or revealing the card', 'Uses "mögen" and at least one of "gern"/"lieber"/"am liebsten" during the exchange', 'Correctly fills in the missing days from the partner''s answers, not from assumption', 'States a shared activity and gives a reason using "lieber" or "am liebsten"')
      ), null, 'Designed as a true two-sided information gap: each partner''s card is deliberately incomplete, so the task only works by actually asking in German, not by reading both halves. Each partner opens this lesson on their own device/account and picks their own role, so the UI genuinely only renders their own card -- not an honor-system instruction to cover the other half.', 15, 10, 'published'),

    (v_lesson, 'writing', 'writing_prompt', 'assessment', 'Schreib 4-5 Sätze: deine Hobbys und Vorlieben.', 'Write 4-5 sentences: your hobbies and preferences.',
      jsonb_build_object(
        'instructions', 'Write 4-5 sentences about your free time: name at least two hobbies, say which you like more using "lieber", and say your overall favorite using "am liebsten" or "Lieblingshobby".',
        'referenceAnswer', 'In meiner Freizeit lese ich gern und ich schwimme auch gern. Ich spiele lieber Tennis als Fußball. Am Wochenende wandere ich am liebsten. Mein Lieblingshobby ist eindeutig das Wandern.',
        'rubric', jsonb_build_array('Names at least two different hobbies', 'Uses "lieber" to compare two things', 'Uses "am liebsten" or a "Lieblings-" compound for an overall favorite', 'At least 4 complete sentences')
      ), null, null, 15, 11, 'published'),

    (v_lesson, 'speaking', 'speaking_prompt', 'assessment', 'Rollenspiel: Tauscht Vorlieben aus.', 'Roleplay: exchange likes and dislikes.',
      jsonb_build_object(
        'instructions', 'With a partner (or alone, speaking aloud): have a short informal conversation about free time. Each person should use "mögen" at least once, and at least one of "gern"/"lieber"/"am liebsten", and should express at least one genuine dislike as well as a like.',
        'modelDialogue', E'A: Magst du Sport?\nB: Ja, aber ich mag Fußball nicht so gern. Ich schwimme lieber.\nA: Interessant! Ich schwimme auch gern. Was ist dein Lieblingshobby?\nB: Am liebsten lese ich Krimis. Und du?\nA: Ich höre am liebsten Musik.',
        'modelDialogueEn', E'A: Do you like sports?\nB: Yes, but I don''t like football that much. I prefer swimming.\nA: Interesting! I like swimming too. What is your favorite hobby?\nB: Reading thrillers is my favorite. And you?\nA: Listening to music is my favorite.',
        'rubric', jsonb_build_array('Uses "mögen" at least once', 'Uses at least one of "gern"/"lieber"/"am liebsten"', 'Expresses at least one genuine dislike, not only likes', 'Correct rounded "ö" pronunciation in "schön"/"mögen"-type words')
      ), null, 'Self-assessment only: browser speech recognition is not a validated pronunciation grader in this app.', 15, 12, 'published');
  end if;

  -- -------------------------------------------------------------------
  -- Weeks 2-16: split the original single lesson in place if the module
  -- still has it, otherwise touch up the (already split) pair's fields
  -- to the canonical values. `threshold` is the exercise sort_order that
  -- moves to Part 2 (matches seed.sql's own split exactly -- 8 for week
  -- 6, which has one extra guided-practice exercise, 7 everywhere else).
  -- -------------------------------------------------------------------
  for v_week in
    select * from (values
      (2, 7,
        'Where You''re From: Learn the Basics (Part 1 of 2)', 'Learn the key vocabulary and grammar for talking about countries and languages: "kommen aus" and the irregular verb "sprechen".', array['vocabulary','grammar'], 15,
        'Where You''re From: Put It Into Practice (Part 2 of 2)', 'Talk about countries, nationalities and languages using "kommen aus" and "sprechen".', array['reading','listening','writing','speaking'], 18),
      (3, 7,
        'Numbers and Age: Learn the Basics (Part 1 of 2)', 'Learn core numbers 0-21 for everyday use, and the grammar for stating age with "sein".', array['vocabulary','grammar'], 15,
        'Numbers and Age: Put It Into Practice (Part 2 of 2)', 'Ask and give your age, phone number and address.', array['reading','listening','writing','speaking'], 18),
      (4, 7,
        'Ordering Food and Drinks: Learn the Basics (Part 1 of 2)', 'Learn basic food/drink vocabulary and the polite ordering verb "möchten".', array['vocabulary','grammar'], 15,
        'Ordering Food and Drinks: Put It Into Practice (Part 2 of 2)', 'Order at a cafe or restaurant using "möchten" and basic food vocabulary.', array['reading','listening','writing','speaking'], 20),
      (5, 7,
        'Shopping and Prices: Learn the Basics (Part 1 of 2)', 'Learn shop/clothing vocabulary and the grammar for asking about prices with "kosten".', array['vocabulary','grammar'], 15,
        'Shopping and Prices: Put It Into Practice (Part 2 of 2)', 'Shop for clothes and everyday items, ask "Was kostet das?", and talk about size, colour and price.', array['reading','listening','writing','speaking'], 20),
      (6, 8,
        'Daily Routines and Time: Learn the Basics (Part 1 of 2)', 'Learn separable verbs like "aufstehen", telling the time, and sequencing connectors (zuerst/dann/danach/zuletzt).', array['vocabulary','grammar'], 18,
        'Daily Routines and Time: Put It Into Practice (Part 2 of 2)', 'Tell the time, describe your daily routine with separable verbs like "aufstehen", and talk about parts of the day.', array['reading','listening','writing','speaking'], 20),
      (7, 7,
        'Directions and Navigation: Learn the Basics (Part 1 of 2)', 'Learn the formal imperative, "zum/zur", and vocabulary for turning, straight ahead, and location.', array['vocabulary','grammar'], 15,
        'Directions and Navigation: Put It Into Practice (Part 2 of 2)', 'Ask for and give directions around a town using the formal imperative, "zum/zur", and words for turning, straight ahead, and location.', array['reading','listening','writing','speaking'], 20),
      (8, 7,
        'Public Transportation: Learn the Basics (Part 1 of 2)', 'Learn the modal verb "müssen" and separable verbs like "umsteigen", "abfahren", and "ankommen".', array['vocabulary','grammar'], 15,
        'Public Transportation: Put It Into Practice (Part 2 of 2)', 'Talk about buses, trains, and trams using the modal verb "müssen" and separable verbs like "umsteigen", "abfahren", and "ankommen".', array['reading','listening','writing','speaking'], 20),
      (9, 7,
        'Talking About Family: Learn the Basics (Part 1 of 2)', 'Learn possessive articles (mein/dein/sein/ihr) and the accusative case with "haben".', array['vocabulary','grammar'], 15,
        'Talking About Family: Put It Into Practice (Part 2 of 2)', 'Describe your family using possessive articles (mein/dein/sein/ihr) and the accusative case with "haben".', array['reading','listening','writing','speaking'], 20),
      (10, 7,
        'Describing Your Home: Learn the Basics (Part 1 of 2)', 'Learn "es gibt" (there is/are), rooms vocabulary, and basic adjectives like "groß" and "klein".', array['vocabulary','grammar'], 15,
        'Describing Your Home: Put It Into Practice (Part 2 of 2)', 'Describe your home using "es gibt" (there is/are), rooms vocabulary, and basic adjectives like "groß" and "klein".', array['reading','listening','pronunciation','writing','speaking'], 22),
      (11, 7,
        'Making Appointments: Learn the Basics (Part 1 of 2)', 'Learn the modal verbs "können" and "wollen" and time expressions.', array['vocabulary','grammar'], 15,
        'Making Appointments: Put It Into Practice (Part 2 of 2)', 'Make, confirm, and change appointments using the modal verbs "können" and "wollen" and time expressions.', array['reading','listening','writing','speaking'], 20),
      (12, 7,
        'Health and How You Feel: Learn the Basics (Part 1 of 2)', 'Learn "weh tun" and the reflexive verb "sich fühlen" for describing symptoms and feelings.', array['vocabulary','grammar'], 15,
        'Health and How You Feel: Put It Into Practice (Part 2 of 2)', 'Describe symptoms and how you feel using "weh tun" and "sich fühlen", and talk about visiting a doctor or pharmacy.', array['reading','listening','writing','speaking'], 20),
      (13, 7,
        'Professions and Studies: Learn the Basics (Part 1 of 2)', 'Learn professions without an article after "sein", and the distinction between "studieren" and "lernen".', array['vocabulary','grammar'], 15,
        'Professions and Studies: Put It Into Practice (Part 2 of 2)', 'Talk about professions and studies using "von Beruf", "arbeiten als", and the distinction between "studieren" and "lernen".', array['reading','listening','writing','speaking'], 22),
      (14, 7,
        'Job Applications: Learn the Basics (Part 1 of 2)', 'Learn "seit" + time expressions and the fixed structure of a formal German email.', array['vocabulary','grammar'], 15,
        'Job Applications: Put It Into Practice (Part 2 of 2)', 'Write a short, formal job-application email and talk about work experience using "seit" and formal greetings/closings.', array['reading','listening','writing','speaking'], 20),
      (15, 7,
        'The Perfekt Tense: Learn the Basics (Part 1 of 2)', 'Learn to form the Perfekt tense ("haben"/"sein" + Partizip II) -- the first past-tense grammar in this course.', array['vocabulary','grammar'], 18,
        'The Perfekt Tense: Put It Into Practice (Part 2 of 2)', 'Talk about past experiences using the Perfekt tense ("haben"/"sein" + Partizip II) -- the first past-tense grammar in this course.', array['reading','listening','writing','speaking'], 20),
      (16, 7,
        'Course Review: Learn the Basics (Part 1 of 2)', 'Review sequencing words (zuerst, dann, danach, zuletzt) and the Perfekt tense needed to build a longer narrative.', array['vocabulary','grammar'], 18,
        'Course Review: Put It Into Practice (Part 2 of 2)', 'Review and combine grammar and vocabulary from across the whole course, using sequencing words (zuerst, dann, danach, zuletzt) to build a longer narrative.', array['reading','listening','writing','speaking'], 22)
    ) as x(week_number, threshold, p1_title, p1_desc, p1_skills, p1_min, p2_title, p2_desc, p2_skills, p2_min)
  loop
    select id into v_module_id from public.modules
      where course_id = v_course_id and week_number = v_week.week_number;

    if v_module_id is null then
      raise notice 'apply_curriculum_transition: module for week % not found -- skipping (expected to exist already).', v_week.week_number;
      continue;
    end if;

    select count(*) into v_lesson_count from public.lessons where module_id = v_module_id;

    if v_lesson_count = 1 then
      select id into v_lesson1_id from public.lessons
        where module_id = v_module_id
        order by sort_order
        limit 1;

      update public.lessons set
        title = v_week.p1_title,
        description = v_week.p1_desc,
        skill_focus = v_week.p1_skills,
        estimated_minutes = v_week.p1_min,
        sort_order = 1,
        status = 'published'
      where id = v_lesson1_id;

      insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
        values (v_module_id, v_week.p2_title, v_week.p2_desc, v_week.p2_skills, 2, 'published', v_week.p2_min)
        returning id into v_lesson2_id;

      update public.exercises set lesson_id = v_lesson2_id
        where lesson_id = v_lesson1_id and sort_order >= v_week.threshold;

    elsif v_lesson_count = 2 then
      update public.lessons set
        title = v_week.p1_title, description = v_week.p1_desc,
        skill_focus = v_week.p1_skills, estimated_minutes = v_week.p1_min
      where module_id = v_module_id
        and id = (select id from public.lessons where module_id = v_module_id order by sort_order limit 1);

      update public.lessons set
        title = v_week.p2_title, description = v_week.p2_desc,
        skill_focus = v_week.p2_skills, estimated_minutes = v_week.p2_min
      where module_id = v_module_id
        and id = (select id from public.lessons where module_id = v_module_id order by sort_order desc limit 1);

    else
      raise notice 'apply_curriculum_transition: module for week % has % lessons (expected 1 or 2) -- skipping to avoid guessing.', v_week.week_number, v_lesson_count;
    end if;
  end loop;

  -- -------------------------------------------------------------------
  -- Re-tag every evidence-bearing exercise with its competencies and
  -- grammar patterns (same mapping as seed.sql; `on conflict do nothing`
  -- makes this safe to re-run, including against exercises this
  -- function itself just repointed above).
  -- -------------------------------------------------------------------
  insert into public.exercise_competencies (exercise_id, competency_id, is_primary)
  select distinct e.id, c.id, (e.type = mp.primary_type)
  from (values
    (1, 'SI1'), (1, 'SI7'), (1, 'SI8'), (1, 'W1'),
    (2, 'L1'), (2, 'SI2'), (2, 'W1'),
    (3, 'L2'), (3, 'R3'), (3, 'SI2'),
    (4, 'SI3'), (4, 'SI6'), (4, 'L4'), (4, 'R1'), (4, 'R3'),
    (5, 'SI3'), (5, 'SI6'), (5, 'L2'), (5, 'R3'),
    (6, 'SP3'), (6, 'W2'), (6, 'W4'),
    (7, 'SI4'), (7, 'L3'), (7, 'R1'), (7, 'R4'), (7, 'SI8'),
    (8, 'SI6'), (8, 'L3'), (8, 'L4'), (8, 'R1'), (8, 'R4'),
    (9, 'SP2'), (9, 'R2'), (9, 'W2'), (9, 'SI2'),
    (10, 'SP1'), (10, 'R1'),
    (11, 'SI5'), (11, 'W3'), (11, 'SI8'), (11, 'L1'),
    (12, 'SP6'), (12, 'SI6'), (12, 'R4'),
    (13, 'SP4'), (13, 'SI2'),
    (14, 'W3'), (14, 'R2'), (14, 'SI8'),
    (15, 'SP5'), (15, 'W4'),
    (16, 'SI7'), (16, 'SI8'), (16, 'SP5'), (16, 'W4'),
    (17, 'SI9'), (17, 'W2'), (17, 'L4'), (17, 'R3')
  ) as wc(week_number, code)
  join public.modules m on m.course_id = v_course_id and m.week_number = wc.week_number
  join public.lessons l on l.module_id = m.id
  join public.exercises e on e.lesson_id = l.id and e.type not in ('explanation', 'flashcard_set')
  join public.competencies c on c.code = wc.code
  join (values
    ('listening', 'listening_comprehension'),
    ('reading', 'reading_comprehension'),
    ('writing', 'writing_prompt'),
    ('spoken_interaction', 'speaking_prompt'),
    ('spoken_production', 'speaking_prompt')
  ) as mp(mode, primary_type) on mp.mode = c.mode
  on conflict (exercise_id, competency_id) do nothing;

  insert into public.exercise_grammar_patterns (exercise_id, grammar_pattern_id, is_primary)
  select distinct e.id, gp.id, true
  from (values
    (2, 'GP2'), (3, 'GP3'), (4, 'GP4'), (5, 'GP5'), (6, 'GP6'), (7, 'GP7'),
    (8, 'GP8'), (9, 'GP9'), (10, 'GP10'), (11, 'GP11'), (12, 'GP12'),
    (13, 'GP13'), (14, 'GP14'), (15, 'GP15'), (16, 'GP15'), (17, 'GP16')
  ) as wg(week_number, code)
  join public.modules m on m.course_id = v_course_id and m.week_number = wg.week_number
  join public.lessons l on l.module_id = m.id
  join public.exercises e on e.lesson_id = l.id and e.skill = 'grammar' and e.type <> 'explanation'
  join public.grammar_patterns gp on gp.code = wg.code
  on conflict (exercise_id, grammar_pattern_id) do nothing;

  insert into public.exercise_grammar_patterns (exercise_id, grammar_pattern_id, is_primary)
  select distinct e.id, gp.id, true
  from public.modules m
  join public.lessons l on l.module_id = m.id
  join public.exercises e on e.lesson_id = l.id and e.skill = 'grammar' and e.type <> 'explanation'
  join public.grammar_patterns gp on gp.code = 'GP1'
  where m.course_id = v_course_id
    and m.week_number = 1
    and e.prompt not ilike '%Telefonnummer%'
    and e.prompt not ilike '%wiederholen%'
    and e.content::text not ilike '%buchstabieren%'
  on conflict (exercise_id, grammar_pattern_id) do nothing;

  -- -------------------------------------------------------------------
  -- The three checkpoint assessments + one practice assessment this
  -- session's content audit found missing (weeks 5-15 and 17 previously
  -- had no standalone assessment). Matched by (cefr_level_id,
  -- recommended_after_week) -- there is exactly one assessment per such
  -- week in this design -- so a second run inserts nothing.
  -- -------------------------------------------------------------------
  v_assessment_id := null;
  insert into public.assessments (cefr_level_id, title, week_number, status, assessment_type, recommended_after_week)
  select v_a1_id, 'Units 5-8 Checkpoint: Shopping, Routines, Directions, Transportation', 8, 'published', 'checkpoint', 8
  where not exists (select 1 from public.assessments where cefr_level_id = v_a1_id and recommended_after_week = 8)
  returning id into v_assessment_id;

  if v_assessment_id is not null then
    insert into public.assessment_questions (assessment_id, skill, prompt, prompt_en, content, correct_answer, max_score, grading_mode, rubric, sort_order)
    values
    (v_assessment_id, 'grammar', 'Wie fragt man nach dem Preis?', 'How do you ask about the price?',
      jsonb_build_object('options', jsonb_build_array('Was kostet das?', 'Wie heißt das?', 'Wo ist das?')), jsonb_build_object('index', 0), 2, 'auto', null, 1),
    (v_assessment_id, 'vocabulary', 'Was bedeutet "aufstehen"?', 'What does "aufstehen" mean?',
      jsonb_build_object('options', jsonb_build_array('to go to sleep', 'to get up', 'to work')), jsonb_build_object('index', 1), 2, 'auto', null, 2),
    (v_assessment_id, 'grammar', 'Komplettiere: Biegen Sie rechts ___. (separable verb "abbiegen")', 'Complete: Biegen Sie rechts ___. (the separable verb "to turn")',
      jsonb_build_object('sentence', 'Biegen Sie rechts ___.'), jsonb_build_object('accepted', jsonb_build_array('ab')), 3, 'auto', null, 3),
    (v_assessment_id, 'reading', 'Lies: "Sie müssen an der Haltestelle umsteigen." Was muss die Person tun?', 'Read: "Sie müssen an der Haltestelle umsteigen." What does the person have to do?',
      jsonb_build_object('options', jsonb_build_array('aussteigen und warten', 'die Verbindung wechseln', 'eine neue Fahrkarte kaufen')), jsonb_build_object('index', 1), 3, 'auto', null, 4),
    (v_assessment_id, 'writing', 'Schreib 3 Sätze über deinen Tagesablauf.', 'Write 3 sentences about your daily routine.',
      '{}'::jsonb, null, 10, 'self', 'Uses at least one separable verb (aufstehen/schlafen gehen), states at least one specific time, 3 complete sentences.', 5),
    (v_assessment_id, 'speaking', 'Sprich 30 Sekunden: Frag nach dem Weg zu einem Ort in deiner Stadt.', 'Speak for 30 seconds: ask for directions to a place in your city.',
      '{}'::jsonb, null, 15, 'self', 'Correctly uses "Wie komme ich zum/zur ...?", includes at least one direction word (links/rechts/geradeaus).', 6);
  end if;

  v_assessment_id := null;
  insert into public.assessments (cefr_level_id, title, week_number, status, assessment_type, recommended_after_week)
  select v_a1_id, 'Units 9-12 Checkpoint: Family, Housing, Appointments, Health', 12, 'published', 'checkpoint', 12
  where not exists (select 1 from public.assessments where cefr_level_id = v_a1_id and recommended_after_week = 12)
  returning id into v_assessment_id;

  if v_assessment_id is not null then
    insert into public.assessment_questions (assessment_id, skill, prompt, prompt_en, content, correct_answer, max_score, grading_mode, rubric, sort_order)
    values
    (v_assessment_id, 'grammar', 'Komplettiere: Ich habe ___ Schwester. (eine, accusative)', 'Complete: Ich habe ___ Schwester. (a sister, accusative)',
      jsonb_build_object('sentence', 'Ich habe ___ Schwester.'), jsonb_build_object('accepted', jsonb_build_array('eine')), 2, 'auto', null, 1),
    (v_assessment_id, 'vocabulary', 'Was bedeutet "es gibt"?', 'What does "es gibt" mean?',
      jsonb_build_object('options', jsonb_build_array('there is / there are', 'it costs', 'it is called')), jsonb_build_object('index', 0), 2, 'auto', null, 2),
    (v_assessment_id, 'grammar', 'Wie fragt man "Do you have time on Monday?" auf Deutsch?', 'How do you ask "Do you have time on Monday?" in German?',
      jsonb_build_object('options', jsonb_build_array('Haben Sie am Montag Zeit?', 'Sind Sie am Montag frei?', 'Kommen Sie am Montag?')), jsonb_build_object('index', 0), 2, 'auto', null, 3),
    (v_assessment_id, 'reading', 'Lies: "Mein Kopf tut weh." Was ist das Problem der Person?', 'Read: "Mein Kopf tut weh." What is the person''s problem?',
      jsonb_build_object('options', jsonb_build_array('Bauchschmerzen', 'Kopfschmerzen', 'Halsschmerzen')), jsonb_build_object('index', 1), 3, 'auto', null, 4),
    (v_assessment_id, 'writing', 'Schreib 3 Sätze über deine Familie oder deine Wohnung.', 'Write 3 sentences about your family or your home.',
      '{}'::jsonb, null, 10, 'self', 'Uses a possessive article correctly (mein/meine) or "es gibt", 3 complete sentences.', 5),
    (v_assessment_id, 'speaking', 'Sprich 30 Sekunden: Vereinbare einen Termin am Telefon.', 'Speak for 30 seconds: make an appointment over the phone.',
      '{}'::jsonb, null, 15, 'self', 'Uses "können" to ask about availability, proposes a specific day/time.', 6);
  end if;

  v_assessment_id := null;
  insert into public.assessments (cefr_level_id, title, week_number, status, assessment_type, recommended_after_week)
  select v_a1_id, 'Units 13-15 Checkpoint: Professions, Job Applications, Past Experiences', 15, 'published', 'checkpoint', 15
  where not exists (select 1 from public.assessments where cefr_level_id = v_a1_id and recommended_after_week = 15)
  returning id into v_assessment_id;

  if v_assessment_id is not null then
    insert into public.assessment_questions (assessment_id, skill, prompt, prompt_en, content, correct_answer, max_score, grading_mode, rubric, sort_order)
    values
    (v_assessment_id, 'grammar', 'Wie sagt man "I am a teacher by profession" auf Deutsch?', 'How do you say "I am a teacher by profession" in German?',
      jsonb_build_object('options', jsonb_build_array('Ich bin Lehrerin von Beruf.', 'Ich bin eine Lehrerin von Beruf.', 'Ich arbeite Lehrerin.')), jsonb_build_object('index', 0), 2, 'auto', null, 1),
    (v_assessment_id, 'vocabulary', 'Was bedeutet "Mit freundlichen Grüßen"?', 'What does "Mit freundlichen Grüßen" mean?',
      jsonb_build_object('options', jsonb_build_array('Kind regards (formal closing)', 'Dear (formal opening)', 'Thank you very much')), jsonb_build_object('index', 0), 2, 'auto', null, 2),
    (v_assessment_id, 'grammar', 'Welches Hilfsverb passt zu "gehen" im Perfekt?', 'Which helper verb goes with "gehen" in the Perfekt?',
      jsonb_build_object('options', jsonb_build_array('haben', 'sein', 'werden')), jsonb_build_object('index', 1), 3, 'auto', null, 3),
    (v_assessment_id, 'reading', 'Lies: "Ich studiere Informatik." Was macht die Person?', 'Read: "Ich studiere Informatik." What is the person doing?',
      jsonb_build_object('options', jsonb_build_array('arbeitet als Informatiker', 'studiert an der Universität', 'lernt Deutsch')), jsonb_build_object('index', 1), 3, 'auto', null, 4),
    (v_assessment_id, 'writing', 'Schreib 3 Sätze im Perfekt: Was hast du letzte Woche gemacht?', 'Write 3 sentences in the Perfekt tense: what did you do last week?',
      '{}'::jsonb, null, 10, 'self', 'Uses at least one Perfekt form with "haben" and one with "sein", 3 complete sentences.', 5),
    (v_assessment_id, 'speaking', 'Sprich 30 Sekunden: Erzähl von deinem Beruf oder Studium.', 'Speak for 30 seconds: talk about your profession or studies.',
      '{}'::jsonb, null, 15, 'self', 'Uses "von Beruf" or "studieren"/"lernen" correctly, states a future goal with "möchte ... werden".', 6);
  end if;

  v_assessment_id := null;
  insert into public.assessments (cefr_level_id, title, week_number, status, assessment_type, recommended_after_week)
  select v_a1_id, 'Practice: Hobbies and Preferences', 17, 'published', 'practice', 17
  where not exists (select 1 from public.assessments where cefr_level_id = v_a1_id and recommended_after_week = 17)
  returning id into v_assessment_id;

  if v_assessment_id is not null then
    insert into public.assessment_questions (assessment_id, skill, prompt, prompt_en, content, correct_answer, max_score, grading_mode, rubric, sort_order)
    values
    (v_assessment_id, 'vocabulary', 'Was bedeutet "am liebsten"?', 'What does "am liebsten" mean?',
      jsonb_build_object('options', jsonb_build_array('favorite thing to do', 'never', 'sometimes')), jsonb_build_object('index', 0), 2, 'auto', null, 1),
    (v_assessment_id, 'grammar', 'Ich spiele ___ Fußball. (to like doing -- with a verb, not "mögen")', 'Complete: I like playing football. (use the adverb form, not "mögen")',
      jsonb_build_object('sentence', 'Ich spiele ___ Fußball.'), jsonb_build_object('accepted', jsonb_build_array('gern', 'gerne')), 2, 'auto', null, 2),
    (v_assessment_id, 'grammar', 'Was bedeutet "mögen" im Unterschied zu "gern"?', 'What distinguishes "mögen" from "gern"?',
      jsonb_build_object('options', jsonb_build_array('"mögen" + Nomen, "gern" + Verb', '"mögen" + Verb, "gern" + Nomen', 'sie bedeuten dasselbe')), jsonb_build_object('index', 0), 2, 'auto', null, 3),
    (v_assessment_id, 'speaking', 'Sprich 20 Sekunden: Was ist dein Lieblingshobby und warum?', 'Speak for 20 seconds: what is your favorite hobby and why?',
      '{}'::jsonb, null, 10, 'self', 'Uses "mögen" or "am liebsten"/"Lieblings-" correctly, gives a reason.', 4);
  end if;

  raise notice 'apply_curriculum_transition: transition applied/verified for course %.', v_course_id;
end;
$func$;

-- Only postgres/service_role may invoke this (it mutates core curriculum
-- content); never anon, never authenticated. Postgres grants every new
-- function EXECUTE on PUBLIC by default, which this revokes.
revoke execute on function public.apply_curriculum_transition() from public;
