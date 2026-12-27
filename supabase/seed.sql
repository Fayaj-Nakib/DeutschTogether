-- DeutschTogether seed data: the 16-week A1 roadmap, with fully usable
-- original content for all 16 weeks (per PRD section 6). All text here is
-- original; external providers are only linked, never scraped or
-- reproduced (section 12).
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
  -- The 27-item CEFR A1 competency map (docs/A1_SYLLABUS.md Section 2;
  -- see docs/EDUCATIONAL_ARCHITECTURE.md Section 2a for the count audit).
  -- Genuinely safe to re-run, like languages/cefr_levels above: keyed on
  -- `code`, which is unique and stable regardless of how many times this
  -- file runs or what the course/module/lesson content below looks like.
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

  -- -------------------------------------------------------------------
  -- Competency prerequisites (00035_competency_framework.sql's
  -- `competency_prerequisites` table existed with zero rows until now --
  -- the redesign brief's governing continuation message, item 2, asked
  -- this be researched and populated, not left empty). Grounded in
  -- docs/A1_SYLLABUS.md Section 2's anchor-unit map and
  -- docs/EDUCATIONAL_ARCHITECTURE.md Section 3's sequencing principles,
  -- cross-checked against this file's own tmp_week_competency map further
  -- down (the actual current first-taught week of each competency, not
  -- the still-unapplied Phase D 16-unit reordering) to confirm every edge
  -- here names a prerequisite taught in the same week as, or strictly
  -- before, the competency it supports -- never after.
  --
  -- Each edge records a real communicative or structural dependency, not
  -- a mechanical "everything taught earlier is a prerequisite of
  -- everything taught later":
  --   - receptive before productive in the same content domain (SI4 and
  --     R4, asking for/reading directions, depend on L3's listening
  --     comprehension of directions, all three taught the same week);
  --   - present-tense description before past-tense narration (SP5
  --     depends on SP3), matching the architecture doc's "structural
  --     buildability" principle directly;
  --   - a broader transactional skill composed from a narrower one
  --     (SI6's general transactional exchange depends on SI3's specific
  --     purchase/request act);
  --   - a productive skill depending on the receptive numeric/temporal
  --     competency its own content actually requires (SI3, SI5, SP3, R3
  --     all depend on L2, understanding numbers/prices/times aloud);
  --   - a competency whose content is a direct elaboration of an earlier
  --     one's domain (SP1/SP2/SP4/SI9/W2 depend on SI2, since "ask/answer
  --     simple personal questions" already covers name/origin/age/home/
  --     family/job -- home, people, job, likes and a personal message are
  --     each one elaboration of that same question set, not a fresh
  --     unrelated skill);
  --   - a later writing competency extending an earlier one (W4, connected
  --     sentences with a connector, depends on W2, a short personal
  --     message) or on the spoken content it writes about (W4 on SP3;
  --     W3, a formal message requesting an appointment, on SI5, making an
  --     appointment, and on SI8, the formality register a formal message
  --     itself requires).
  -- Genuinely foundational competencies -- SI1, SI7, SI8, W1, L1, R1, R2 --
  -- have no prerequisite here, which is correct, not an omission: nothing
  -- in this syllabus actually requires another competency before them.
  -- -------------------------------------------------------------------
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

  -- -------------------------------------------------------------------
  -- Grammar patterns (00040_grammar_patterns.sql), item 3 of the redesign
  -- brief's governing continuation message. One row per distinct new
  -- grammar point actually introduced in this file's 17 weeks (the
  -- "Grammar focus:" explanation exercise each week names it); week 16
  -- introduces nothing new (its own explanation exercise says so) and is
  -- tagged to GP15 (the Perfekt tense) below instead, as genuine spiral
  -- reinforcement, not a fresh pattern. Safe to re-run, keyed on `code`,
  -- same convention as the competencies insert above.
  -- -------------------------------------------------------------------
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
  --
  -- Matched on `cefr_level_id` alone, not on an exact title string: there
  -- is only ever one A1 course, and this course's own title has already
  -- changed once in this project's history ('A1 Foundations - 16-Week
  -- Plan' -> 'A1 Foundations', de-emphasizing calendar-week framing). A
  -- title-based guard would silently fail to find an existing course
  -- under its old title and re-insert a duplicate -- see docs/DEPLOYMENT.md
  -- and `00041_curriculum_production_transition.sql`'s own header for the
  -- production-deployment-gap finding this fixes.
  if exists (
    select 1 from public.courses where cefr_level_id = v_a1_id
  ) then
    raise notice 'Seed already applied: an A1 course already exists -- skipping curriculum/vocabulary/exercise/assessment seeding to avoid duplicating it. Language, CEFR level, competency, prerequisite and grammar-pattern rows above were still safely upserted.';
    return;
  end if;

  -- -------------------------------------------------------------------
  -- Course + 16 thematic modules (structural roadmap; a 17th, SI9's
  -- "Free time, hobbies and preferences" unit, is added further below).
  -- This curriculum is original planning content, not an official CEFR
  -- certification path.
  --
  -- Deliberately NOT titled/described as a "16-week plan": per
  -- docs/EDUCATIONAL_ARCHITECTURE.md Section 10 and
  -- `00036_retention_and_curriculum_versioning.sql`'s own comment on
  -- `modules.week_number` ("a course's thematic units are no longer
  -- calendar-bound ... not a literal week"), these are a content-driven
  -- sequence of units, not a rigid one-per-calendar-week schedule --
  -- learning is self-paced and mastery-gated, not deadline-gated. The
  -- `week_number` column name and value are kept (for internal
  -- ordering and the week-driven exercise_competencies backfill below)
  -- but no learner-facing title or description implies a calendar pace.
  -- -------------------------------------------------------------------
  insert into public.courses (cefr_level_id, title, description, sort_order, status)
    values (v_a1_id, 'A1 Foundations',
      'An original study plan covering practical A1 German for everyday communication, organized into thematic units you work through at your own pace. Completing it is a planning milestone, not an official CEFR certificate.',
      1, 'published')
    returning id into v_course_id;

  for i in 1..16 loop
    insert into public.modules (course_id, title, description, week_number, sort_order, status)
    values (
      v_course_id,
      v_week_titles[i],
      format('An A1 unit on %s: vocabulary, grammar, reading, listening, writing and speaking.', lower(v_week_titles[i])),
      i, i,
      case when i <= 16 then 'published' else 'planned' end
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

  -- ---------------------------------------------------------------------
  -- WEEK 1, second lesson: "Wenn man etwas nicht versteht" -- competency
  -- SI7 ("use basic repair strategies"). Genuinely missing content: SI7
  -- was tagged to week 1 by Phase D's re-tagging pass below, but no
  -- exercise anywhere actually taught these phrases -- the only place
  -- they appeared was SI7's own competency description. This is a short,
  -- single-competency micro-lesson (the granularity docs/A1_SYLLABUS.md
  -- Section 10 and priority #3 call for), not a full week.
  -- ---------------------------------------------------------------------
  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod1, 'Wenn man etwas nicht versteht',
      'Learn to repair a conversation breakdown: ask someone to repeat, slow down, spell a word, or clarify meaning, in both formal and informal register.',
      array['vocabulary','grammar','listening','speaking'], 2, 'published', 20)
    returning id into v_lesson;

  insert into public.vocabulary (language_id, german_word, article, plural_form, english_meaning, example_sentence_de, example_sentence_en, cefr_level_id, lesson_id)
    values
    (v_lang_id, 'Wie bitte?', null, null, 'pardon? / excuse me?', 'Wie bitte? Ich habe Sie nicht verstanden.', 'Pardon? I didn''t understand you.', v_a1_id, v_lesson),
    (v_lang_id, 'Können Sie das bitte wiederholen?', null, null, 'could you repeat that, please? (formal)', 'Können Sie das bitte wiederholen? Ich habe die Nummer nicht gehört.', 'Could you repeat that, please? I didn''t hear the number.', v_a1_id, v_lesson),
    (v_lang_id, 'Kannst du das bitte wiederholen?', null, null, 'could you repeat that, please? (informal)', 'Kannst du das bitte wiederholen? Ich war nicht sicher.', 'Could you repeat that, please? I wasn''t sure.', v_a1_id, v_lesson),
    (v_lang_id, 'Ich verstehe das nicht.', null, null, 'I don''t understand that.', 'Entschuldigung, ich verstehe das nicht.', 'Sorry, I don''t understand that.', v_a1_id, v_lesson),
    (v_lang_id, 'Können Sie das bitte buchstabieren?', null, null, 'could you spell that, please? (formal)', 'Wie schreibt man Ihren Namen? Können Sie das bitte buchstabieren?', 'How do you write your name? Could you spell that, please?', v_a1_id, v_lesson),
    (v_lang_id, 'Langsamer, bitte.', null, null, 'slower, please.', 'Langsamer, bitte -- ich lerne noch Deutsch.', 'Slower, please -- I''m still learning German.', v_a1_id, v_lesson),
    (v_lang_id, 'Noch einmal, bitte.', null, null, 'once more, please.', 'Noch einmal, bitte. Ich war kurz abgelenkt.', 'Once more, please. I was briefly distracted.', v_a1_id, v_lesson),
    (v_lang_id, 'Was bedeutet das?', null, null, 'what does that mean?', 'Das Wort "Termin" -- was bedeutet das?', 'The word "Termin" -- what does that mean?', v_a1_id, v_lesson);

  insert into public.exercises (lesson_id, skill, type, stage, prompt, prompt_en, content, correct_answer, explanation, points, sort_order, status)
  values
  (v_lesson, 'grammar', 'explanation', 'teach', 'Pragmatics focus: repairing a breakdown in conversation', null,
    jsonb_build_object(
      'body', 'Nobody understands everything the first time, in any language -- what matters is having a few reliable phrases ready instead of staying silent. "Wie bitte?" works any time you did not catch something at all. "Können Sie das bitte wiederholen?" (formal, "Sie") or "Kannst du das bitte wiederholen?" (informal, "du") asks someone to say it again. "Ich verstehe das nicht" says you heard the words but not the meaning -- often followed by "Was bedeutet das?" to ask what a specific word means. "Langsamer, bitte" asks someone to slow down, and "Können Sie das bitte buchstabieren?" asks them to spell a word letter by letter, useful for names and addresses.',
      'examples', jsonb_build_array(
        jsonb_build_object('de', 'Wie bitte? Ich habe das nicht gehört.', 'en', 'Pardon? I didn''t hear that.'),
        jsonb_build_object('de', 'Können Sie das bitte wiederholen?', 'en', 'Could you repeat that, please? (formal, use "Sie")'),
        jsonb_build_object('de', 'Können Sie das bitte buchstabieren?', 'en', 'Could you spell that, please? -- letter by letter')
      )
    ), null, null, 0, 1, 'published'),

  (v_lesson, 'listening', 'explanation', 'demonstrate', 'Worked example: asking a pharmacist to repeat a price', null,
    jsonb_build_object(
      'worked_example', E'Kunde: Was kostet das, bitte?\nApotheker: Das kostet achtzehn Euro fünfzig.\nKunde: Wie bitte? Können Sie das bitte wiederholen?\nApotheker: Achtzehn Euro fünfzig.\nKunde: Ah, danke. Und können Sie das langsamer sagen -- ich bin mir bei den Zahlen nicht sicher.\nApotheker: Natürlich: acht-zehn Euro, fünf-zig Cent.\nKunde: Jetzt verstehe ich. Danke!',
      'notes', jsonb_build_array(
        'The customer does not guess or stay quiet when the price is unclear -- "Wie bitte?" and "Können Sie das bitte wiederholen?" buy another chance to hear it.',
        '"Und können Sie das langsamer sagen" adds a second, different repair strategy when one repetition is still not enough -- repair is often more than one exchange.',
        'This stays formal throughout ("Sie"), appropriate for a stranger in a shop -- compare the informal "du" version taught in the vocabulary above.'
      )
    ), null, null, 0, 2, 'published'),

  (v_lesson, 'vocabulary', 'flashcard_set', 'teach', 'Review today''s repair-strategy phrases', null,
    jsonb_build_object('vocabulary_ids', (select jsonb_agg(id) from public.vocabulary where lesson_id = v_lesson)),
    null, null, 5, 3, 'published'),

  (v_lesson, 'grammar', 'multiple_choice', 'guided_practice', 'Du hast die Telefonnummer nicht verstanden. Was sagst du?', 'You didn''t understand the phone number. What do you say?',
    jsonb_build_object('question', 'Du hast die Telefonnummer nicht verstanden. Was sagst du?', 'options', jsonb_build_array('Können Sie das bitte wiederholen?', 'Auf Wiedersehen!', 'Das ist mir egal.', 'Guten Appetit!')),
    jsonb_build_object('index', 0),
    'Asking the speaker to repeat the number is the direct repair strategy here; the other options either end the conversation or are unrelated set phrases.', 10, 4, 'published'),

  (v_lesson, 'grammar', 'fill_blank', 'guided_practice', 'Entschuldigung, ich habe Sie nicht verstanden. ___ Sie das bitte wiederholen?', 'Excuse me, I didn''t understand you. Could you repeat that, please? (formal)',
    jsonb_build_object('sentence', 'Entschuldigung, ich habe Sie nicht verstanden. ___ Sie das bitte wiederholen?', 'hint', 'können'),
    jsonb_build_object('accepted', jsonb_build_array('Können', 'können')),
    '"Können Sie ... wiederholen?" is the formal request pattern: modal verb "können" conjugated for "Sie", then the main verb at the end.', 10, 5, 'published'),

  (v_lesson, 'grammar', 'sentence_order', 'guided_practice', 'Bring die Wörter in die richtige Reihenfolge.', 'Put the words in the correct order.',
    jsonb_build_object('words', jsonb_build_array('Können', 'Sie', 'das', 'bitte', 'buchstabieren?')),
    jsonb_build_object('sentence', 'Können Sie das bitte buchstabieren?'),
    'Asking someone to spell a word out letter by letter is especially useful for names and street addresses.', 10, 6, 'published'),

  (v_lesson, 'pronunciation', 'listening_comprehension', 'independent_practice', 'Hör zu: ich-Laut oder ach-Laut?', 'Listen: the "ich" sound or the "ach" sound?',
    jsonb_build_object(
      'transcript', 'ich',
      'ttsLang', 'de-DE',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Welchen Laut hörst du am Ende des Wortes?', 'options', jsonb_build_array('den "ich"-Laut (wie in "ich", "nicht")', 'den "ach"-Laut (wie in "ach", "auch")'), 'answerIndex', 0)
      )
    ), null, 'A genuine minimal-contrast pronunciation drill (docs/A1_SYLLABUS.md Section 3): the front "ich"-Laut after e/i/ö/ü vs. the back "ach"-Laut after a/o/u -- both appear in this lesson''s own vocabulary ("nicht" vs. "noch einmal").', 10, 7, 'published'),

  (v_lesson, 'listening', 'listening_comprehension', 'independent_practice', 'Hör zu und beantworte die Fragen.', 'Listen and answer the questions.',
    jsonb_build_object(
      'transcript', 'Entschuldigung, wie bitte? Können Sie das bitte wiederholen? Ich habe Sie nicht verstanden. Können Sie das auch bitte buchstabieren?',
      'ttsLang', 'de-DE',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Was möchte die Person zuerst?', 'options', jsonb_build_array('dass es wiederholt wird', 'die Rechnung', 'einen neuen Termin'), 'answerIndex', 0),
        jsonb_build_object('q', 'Was möchte die Person am Ende?', 'options', jsonb_build_array('dass es langsamer gesagt wird', 'dass es buchstabiert wird', 'dass es auf Englisch gesagt wird'), 'answerIndex', 1)
      )
    ), null, null, 10, 8, 'published'),

  (v_lesson, 'speaking', 'speaking_prompt', 'assessment', 'Rollenspiel: Ein Missverständnis reparieren', 'Roleplay: repair a misunderstanding',
    jsonb_build_object(
      'instructions', 'With a partner: Partner A says a short sentence quickly and quietly (a name, a time, or a price). Partner B must genuinely not fully catch it and use at least one real repair phrase from this lesson (not just "was?") to get it repeated, slowed down, or spelled, then confirm what they understood. Swap roles. Alone: simulate both sides aloud.',
      'modelDialogue', E'A: Der Termin ist am siebzehnten um halb zehn.\nB: Wie bitte? Können Sie das bitte wiederholen und langsamer sagen?\nA: Der Termin ist am sieb-zehn-ten um halb zehn.\nB: Ah, verstanden -- am siebzehnten um halb zehn. Danke!',
      'modelDialogueEn', E'A: The appointment is on the seventeenth at half past nine.\nB: Pardon? Could you repeat that and say it more slowly?\nA: The appointment is on the sev-en-teenth at half past nine.\nB: Ah, understood -- the seventeenth at half past nine. Thanks!',
      'rubric', jsonb_build_array('Uses at least one genuine repair phrase from this lesson, not a generic "what?"', 'Uses the correct formality register (Sie vs. du) for the simulated situation', 'Confirms back what was understood after the repair', 'Natural pronunciation of "ch" in "ich"/"nicht" vs. "ach"/"noch"')
    ), null, 'Self-assessment only: browser speech recognition is not a validated pronunciation grader in this app.', 15, 9, 'published');

  -- =====================================================================
  -- WEEK 2: Countries and languages
  -- =====================================================================
  select id into v_mod2 from public.modules where course_id = v_course_id and week_number = 2;

  -- Phase: lesson-granularity reevaluation (redesign brief's governing
  -- continuation message, item 1). A single ~35-40 minute lesson bundling
  -- grammar teaching, guided practice, and independent reading/listening/
  -- writing/speaking production in one sitting does not match
  -- docs/EDUCATIONAL_ARCHITECTURE.md Section 3's own explicit sizing
  -- guidance ("more, shorter units", 12-20 minute micro-lessons), which
  -- this content predates. Split into two micro-lessons at the natural
  -- seam already used for week 1's own two-lesson split: Part 1 teaches
  -- the grammar/vocabulary and drills it with guided practice; Part 2
  -- applies it productively (reading, listening, writing, speaking).
  -- Both lessons are independently mastery-gated (00030), which is a
  -- genuine pedagogical improvement, not just a cosmetic split: a
  -- learner who struggles with the grammar itself is now assessed on
  -- that before being asked to also produce it in a fuller task.
  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod2, 'Where You''re From: Learn the Basics (Part 1 of 2)',
      'Learn the key vocabulary and grammar for talking about countries and languages: "kommen aus" and the irregular verb "sprechen".',
      array['vocabulary','grammar'], 1, 'published', 15)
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
    '"Woher" (from where) starts the W-question, followed by the verb in position two.', 10, 6, 'published');

  insert into public.curriculum_resources (lesson_id, title, url, provider, description, resource_type) values
  (v_lesson, 'Nicos Weg A1 - Countries & origins', 'https://learngerman.dw.com/de/nicos-weg/c-36519697', 'DW Nicos Weg', 'Related free episodes on introducing yourself and your origin.', 'video'),
  (v_lesson, 'VHS-Lernportal A1 modules', 'https://www.vhs-lernportal.de/', 'VHS-Lernportal', 'Free structured A1-B1 practice modules.', 'external_link');

  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod2, 'Where You''re From: Put It Into Practice (Part 2 of 2)',
      'Talk about countries, nationalities and languages using "kommen aus" and "sprechen".',
      array['reading','listening','writing','speaking'], 2, 'published', 18)
    returning id into v_lesson;

  insert into public.exercises (lesson_id, skill, type, stage, prompt, prompt_en, content, correct_answer, explanation, points, sort_order, status)
  values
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

  -- =====================================================================
  -- WEEK 3: Numbers and personal information
  -- =====================================================================
  select id into v_mod3 from public.modules where course_id = v_course_id and week_number = 3;

  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod3, 'Numbers and Age: Learn the Basics (Part 1 of 2)',
      'Learn core numbers 0-21 for everyday use, and the grammar for stating age with "sein".',
      array['vocabulary','grammar'], 1, 'published', 15)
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
    jsonb_build_object('sentence', 'Wie ist deine Telefonnummer?'), null, 10, 6, 'published');

  insert into public.curriculum_resources (lesson_id, title, url, provider, description, resource_type) values
  (v_lesson, 'Goethe-Institut: numbers & everyday phrases', 'https://www.goethe.de/en/spr/kur/stu.html', 'Goethe-Institut', 'Official supplementary A1 materials overview.', 'external_link'),
  (v_lesson, 'Easy German - street interviews', 'https://www.youtube.com/@EasyGerman', 'Easy German', 'Real-life native speaker interviews with subtitles.', 'video');

  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod3, 'Numbers and Age: Put It Into Practice (Part 2 of 2)',
      'Ask and give your age, phone number and address.',
      array['reading','listening','writing','speaking'], 2, 'published', 18)
    returning id into v_lesson;

  insert into public.exercises (lesson_id, skill, type, stage, prompt, prompt_en, content, correct_answer, explanation, points, sort_order, status)
  values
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

  -- =====================================================================
  -- WEEK 4: Food, drinks and ordering
  -- =====================================================================
  select id into v_mod4 from public.modules where course_id = v_course_id and week_number = 4;

  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod4, 'Ordering Food and Drinks: Learn the Basics (Part 1 of 2)',
      'Learn basic food/drink vocabulary and the polite ordering verb "möchten".',
      array['vocabulary','grammar'], 1, 'published', 15)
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
    jsonb_build_object('sentence', 'Ich möchte einen Kaffee, bitte.'), null, 10, 6, 'published');

  insert into public.curriculum_resources (lesson_id, title, url, provider, description, resource_type) values
  (v_lesson, 'Nicos Weg A1 - Im Café / Restaurant', 'https://learngerman.dw.com/de/nicos-weg/c-36519697', 'DW Nicos Weg', 'Related free episodes on ordering food.', 'video'),
  (v_lesson, 'Netzwerk neu A1 companion materials', 'https://www.klett-sprachen.de/netzwerk-neu/', 'Netzwerk neu', 'Official textbook companion site (purchase/reference only).', 'external_link');

  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod4, 'Ordering Food and Drinks: Put It Into Practice (Part 2 of 2)',
      'Order at a cafe or restaurant using "möchten" and basic food vocabulary.',
      array['reading','listening','writing','speaking'], 2, 'published', 20)
    returning id into v_lesson;

  insert into public.exercises (lesson_id, skill, type, stage, prompt, prompt_en, content, correct_answer, explanation, points, sort_order, status)
  values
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

  -- =====================================================================
  -- WEEK 5: Shopping and prices
  -- =====================================================================
  select id into v_mod from public.modules where course_id = v_course_id and week_number = 5;

  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod, 'Shopping and Prices: Learn the Basics (Part 1 of 2)',
      'Learn shop/clothing vocabulary and the grammar for asking about prices with "kosten".',
      array['vocabulary','grammar'], 1, 'published', 15)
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
    jsonb_build_object('sentence', 'Was kostet das Hemd?'), null, 10, 6, 'published');

  insert into public.curriculum_resources (lesson_id, title, url, provider, description, resource_type) values
  (v_lesson, 'Nicos Weg A1 - Einkaufen', 'https://learngerman.dw.com/de/nicos-weg/c-36519697', 'DW Nicos Weg', 'Related free episodes on shopping and prices.', 'video'),
  (v_lesson, 'VHS-Lernportal A1 shopping unit', 'https://www.vhs-lernportal.de/', 'VHS-Lernportal', 'Free structured practice covering shopping vocabulary.', 'external_link');

  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod, 'Shopping and Prices: Put It Into Practice (Part 2 of 2)',
      'Shop for clothes and everyday items, ask "Was kostet das?", and talk about size, colour and price.',
      array['reading','listening','writing','speaking'], 2, 'published', 20)
    returning id into v_lesson;

  insert into public.exercises (lesson_id, skill, type, stage, prompt, prompt_en, content, correct_answer, explanation, points, sort_order, status)
  values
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

  -- =====================================================================
  -- WEEK 6: Daily routines and time
  -- =====================================================================
  select id into v_mod from public.modules where course_id = v_course_id and week_number = 6;

  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod, 'Daily Routines and Time: Learn the Basics (Part 1 of 2)',
      'Learn separable verbs like "aufstehen", telling the time, and sequencing connectors (zuerst/dann/danach/zuletzt).',
      array['vocabulary','grammar'], 1, 'published', 18)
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
    (v_lang_id, 'das Wochenende', null, 'die Wochenenden', 'weekend', 'Am Wochenende schlafe ich lange.', 'On the weekend I sleep in.', v_a1_id, v_lesson),
    (v_lang_id, 'zuerst', null, null, 'first (sequencing connector)', 'Zuerst stehe ich auf.', 'First I get up.', v_a1_id, v_lesson),
    (v_lang_id, 'dann', null, null, 'then (sequencing connector)', 'Dann frühstücke ich.', 'Then I have breakfast.', v_a1_id, v_lesson),
    (v_lang_id, 'danach', null, null, 'after that (sequencing connector)', 'Danach fahre ich zur Arbeit.', 'After that I drive to work.', v_a1_id, v_lesson),
    (v_lang_id, 'zuletzt', null, null, 'finally / last (sequencing connector)', 'Zuletzt gehe ich schlafen.', 'Finally I go to sleep.', v_a1_id, v_lesson);

  insert into public.exercises (lesson_id, skill, type, stage, prompt, prompt_en, content, correct_answer, explanation, points, sort_order, status)
  values
  (v_lesson, 'grammar', 'explanation', 'teach', 'Grammar focus: separable verbs, telling the time, and sequencing a routine', null,
    jsonb_build_object(
      'body', 'Separable verbs like "aufstehen" (to get up) split in a main clause: the prefix ("auf") detaches and moves to the very end of the sentence, while the core verb ("stehe") stays in position two -- "Ich stehe um sieben Uhr auf." Time of day is stated with "um ... Uhr" ("at ... o''clock"), and parts of the day use adverbs ending in "-s": morgens, mittags, abends. To connect several steps of a routine into one flowing description rather than a list of disconnected sentences, German uses a small set of sequencing connectors: "zuerst" (first), "dann" (then), "danach" (after that), "zuletzt" (finally) -- each one, like other time expressions, can start the sentence and send the verb straight after it into position two: "Zuerst stehe ich auf. Dann frühstücke ich."',
      'examples', jsonb_build_array(
        jsonb_build_object('de', 'Ich stehe um sieben Uhr auf.', 'en', 'I get up at seven o''clock. ("auf" moves to the end)'),
        jsonb_build_object('de', 'Zuerst stehe ich auf. Dann frühstücke ich.', 'en', 'First I get up. Then I have breakfast. (connectors link the steps)'),
        jsonb_build_object('de', 'Abends lese ich gern.', 'en', 'In the evening I like to read.')
      )
    ), null, null, 0, 1, 'published'),

  (v_lesson, 'reading', 'explanation', 'demonstrate', 'Worked example: a daily routine', null,
    jsonb_build_object(
      'worked_example', E'Mein Tag\nZuerst stehe ich um sieben Uhr auf. Dann frühstücke ich und trinke Kaffee. Danach arbeite ich von neun bis fünf. Abends koche ich und lese ein bisschen. Zuletzt gehe ich um elf Uhr schlafen.',
      'notes', jsonb_build_array(
        '"Ich stehe ... auf" and "Ich gehe ... schlafen" both show a verb part sent to the end of the clause.',
        '"von neun bis fünf" (from nine to five) is the pattern for a time range.',
        '"Zuerst", "Dann", "Danach" and "Zuletzt" open four of the five sentences and connect them into one sequence -- each sends the conjugated verb straight after it, the same position-two rule as any other sentence opener.'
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

  (v_lesson, 'grammar', 'fill_blank', 'guided_practice', 'Komplettiere: ___ stehe ich auf. ___ frühstücke ich. (zuerst, dann)', 'Complete: ___ I get up. ___ I have breakfast. (first, then)',
    jsonb_build_object('sentence', '___ stehe ich auf. ___ frühstücke ich.', 'hint', 'zuerst ... dann'),
    jsonb_build_object('accepted', jsonb_build_array('Zuerst ... Dann', 'zuerst ... dann', 'Zuerst ... dann', 'zuerst ... Dann')),
    '"Zuerst" and "dann" are sequencing connectors: each opens its sentence and sends the conjugated verb straight after it into position two.', 10, 7, 'published');

  insert into public.curriculum_resources (lesson_id, title, url, provider, description, resource_type) values
  (v_lesson, 'Nicos Weg A1 - Tagesablauf und Uhrzeit', 'https://learngerman.dw.com/de/nicos-weg/c-36519697', 'DW Nicos Weg', 'Related free episodes on daily routines and telling the time.', 'video'),
  (v_lesson, 'Easy German - a day in the life', 'https://www.youtube.com/@EasyGerman', 'Easy German', 'Native speaker interviews about daily routines, with subtitles.', 'video');

  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod, 'Daily Routines and Time: Put It Into Practice (Part 2 of 2)',
      'Tell the time, describe your daily routine with separable verbs like "aufstehen", and talk about parts of the day.',
      array['reading','listening','writing','speaking'], 2, 'published', 20)
    returning id into v_lesson;

  insert into public.exercises (lesson_id, skill, type, stage, prompt, prompt_en, content, correct_answer, explanation, points, sort_order, status)
  values
  (v_lesson, 'reading', 'reading_comprehension', 'independent_practice', 'Lies den Tagesablauf und beantworte die Fragen.', 'Read the daily routine and answer the questions.',
    jsonb_build_object(
      'passage', E'Mein Tag\nZuerst stehe ich um sieben Uhr auf. Dann frühstücke ich und trinke Kaffee. Danach arbeite ich von neun bis fünf. Abends koche ich und lese ein bisschen. Zuletzt gehe ich um elf Uhr schlafen.',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Um wie viel Uhr steht die Person auf?', 'options', jsonb_build_array('sieben Uhr', 'neun Uhr', 'elf Uhr'), 'answerIndex', 0),
        jsonb_build_object('q', 'Was macht die Person zuletzt?', 'options', jsonb_build_array('arbeiten', 'frühstücken', 'schlafen gehen'), 'answerIndex', 2)
      )
    ), null, null, 15, 8, 'published'),

  (v_lesson, 'listening', 'listening_comprehension', 'independent_practice', 'Hör zu und beantworte die Fragen zum Tagesablauf.', 'Listen and answer the questions about the daily routine.',
    jsonb_build_object(
      'transcript', 'Zuerst stehe ich jeden Tag um sechs Uhr auf. Dann esse ich mittags zu Hause. Am Wochenende schlafe ich länger, bis neun Uhr.',
      'ttsLang', 'de-DE',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Um wie viel Uhr steht die Person normalerweise auf?', 'options', jsonb_build_array('sechs Uhr', 'neun Uhr', 'acht Uhr'), 'answerIndex', 0),
        jsonb_build_object('q', 'Bis wann schläft sie am Wochenende?', 'options', jsonb_build_array('sechs Uhr', 'neun Uhr'), 'answerIndex', 1)
      )
    ), null, null, 10, 9, 'published'),

  (v_lesson, 'writing', 'writing_prompt', 'assessment', 'Schreib 4-5 Sätze über deinen Tagesablauf.', 'Write 4-5 sentences about your daily routine.',
    jsonb_build_object(
      'instructions', 'Write 4-5 sentences describing your typical daily routine: when you get up, eat, work or study, and go to sleep. Connect at least two of the sentences with a sequencing connector (zuerst/dann/danach/zuletzt).',
      'referenceAnswer', 'Zuerst stehe ich um sieben Uhr auf. Dann frühstücke ich. Danach lerne ich von neun bis zwölf Uhr Deutsch. Zuletzt gehe ich um elf Uhr schlafen.',
      'rubric', jsonb_build_array('Uses at least one separable verb (aufstehen/schlafen gehen)', 'Includes at least two specific times with "um ... Uhr"', 'Uses at least one connector word (zuerst/dann/danach/zuletzt)', 'At least 4 complete sentences')
    ), null, null, 15, 10, 'published'),

  (v_lesson, 'speaking', 'speaking_prompt', 'assessment', 'Sprich: Beschreibe deinen typischen Tag.', 'Speak: describe your typical day.',
    jsonb_build_object(
      'instructions', 'Speak aloud (or with a partner): describe your typical day from morning to night, including at least three specific times and at least one sequencing connector (zuerst/dann/danach/zuletzt).',
      'modelDialogue', E'A: Wie sieht dein Tag aus?\nB: Zuerst stehe ich um ... Uhr auf. Dann ... . Abends ... .',
      'modelDialogueEn', E'A: What does your day look like?\nB: First I get up at ... o''clock. Then ... . In the evening ... .',
      'rubric', jsonb_build_array('Uses separable verbs correctly (verb at the end)', 'States at least three specific times', 'Uses at least one connector word (zuerst/dann/danach/zuletzt)', 'Logical order: morning to evening')
    ), null, null, 15, 11, 'published');

  -- =====================================================================
  -- WEEK 7: Directions and city navigation
  -- =====================================================================
  select id into v_mod from public.modules where course_id = v_course_id and week_number = 7;

  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod, 'Directions and Navigation: Learn the Basics (Part 1 of 2)',
      'Learn the formal imperative, "zum/zur", and vocabulary for turning, straight ahead, and location.',
      array['vocabulary','grammar'], 1, 'published', 15)
    returning id into v_lesson;

  insert into public.vocabulary (language_id, german_word, article, plural_form, english_meaning, example_sentence_de, example_sentence_en, cefr_level_id, lesson_id)
    values
    (v_lang_id, 'die Straße', null, 'die Straßen', 'street', 'Die Straße ist sehr lang.', 'The street is very long.', v_a1_id, v_lesson),
    (v_lang_id, 'der Platz', null, 'die Plätze', 'square', 'Der Marktplatz ist in der Stadtmitte.', 'The market square is in the city centre.', v_a1_id, v_lesson),
    (v_lang_id, 'die Ampel', null, 'die Ampeln', 'traffic light', 'Die Ampel ist rot.', 'The traffic light is red.', v_a1_id, v_lesson),
    (v_lang_id, 'die Kreuzung', null, 'die Kreuzungen', 'intersection', 'An der Kreuzung links abbiegen.', 'Turn left at the intersection.', v_a1_id, v_lesson),
    (v_lang_id, 'geradeaus', null, null, 'straight ahead', 'Gehen Sie geradeaus.', 'Go straight ahead.', v_a1_id, v_lesson),
    (v_lang_id, 'links', null, null, 'left', 'Biegen Sie links ab.', 'Turn left.', v_a1_id, v_lesson),
    (v_lang_id, 'rechts', null, null, 'right', 'Nehmen Sie die erste Straße rechts.', 'Take the first street on the right.', v_a1_id, v_lesson),
    (v_lang_id, 'die Ecke', null, 'die Ecken', 'corner', 'Die Bank ist an der Ecke.', 'The bank is on the corner.', v_a1_id, v_lesson),
    (v_lang_id, 'gegenüber', null, null, 'opposite', 'Die Apotheke ist gegenüber vom Bahnhof.', 'The pharmacy is opposite the train station.', v_a1_id, v_lesson),
    (v_lang_id, 'zwischen', null, null, 'between', 'Die Schule ist zwischen der Bank und dem Rathaus.', 'The school is between the bank and the city hall.', v_a1_id, v_lesson),
    (v_lang_id, 'abbiegen', null, null, 'to turn', 'Biegen Sie rechts ab.', 'Turn right.', v_a1_id, v_lesson),
    (v_lang_id, 'der Bahnhof', null, 'die Bahnhöfe', 'train station', 'Wie komme ich zum Bahnhof?', 'How do I get to the train station?', v_a1_id, v_lesson),
    (v_lang_id, 'das Rathaus', null, 'die Rathäuser', 'city hall', 'Das Rathaus ist am Marktplatz.', 'The city hall is at the market square.', v_a1_id, v_lesson),
    (v_lang_id, 'die Bank', null, 'die Banken', 'bank', 'Wie komme ich zur Bank?', 'How do I get to the bank?', v_a1_id, v_lesson);

  insert into public.exercises (lesson_id, skill, type, stage, prompt, prompt_en, content, correct_answer, explanation, points, sort_order, status)
  values
  (v_lesson, 'grammar', 'explanation', 'teach', 'Grammar focus: the formal imperative, and "zum"/"zur"', null,
    jsonb_build_object(
      'body', 'Giving directions politely uses the formal imperative: move the verb to the very front of the sentence and add "Sie" right after it -- "Gehen Sie geradeaus." A separable verb''s prefix still moves to the end, even in this command form: "Biegen Sie rechts ab." To ask "how do I get to...", German contracts "zu + dem" to "zum" for der/das nouns, and "zu + der" to "zur" for die nouns: "Wie komme ich zum Bahnhof?" (der Bahnhof) but "Wie komme ich zur Bank?" (die Bank). Directions also often use ordinal adjectives -- die erste Straße, die zweite Straße, die dritte Straße (the first/second/third street) -- worth recognizing now even before learning the full ordinal-number system.',
      'examples', jsonb_build_array(
        jsonb_build_object('de', 'Gehen Sie geradeaus.', 'en', 'Go straight ahead. (formal imperative)'),
        jsonb_build_object('de', 'Biegen Sie an der Ampel links ab.', 'en', 'Turn left at the traffic light. ("ab" moves to the end)'),
        jsonb_build_object('de', 'Wie komme ich zum Bahnhof? / Wie komme ich zur Bank?', 'en', 'How do I get to the train station? / How do I get to the bank? ("zum" for der/das, "zur" for die)')
      )
    ), null, null, 0, 1, 'published'),

  (v_lesson, 'reading', 'explanation', 'demonstrate', 'Worked example: asking for directions', null,
    jsonb_build_object(
      'worked_example', E'A: Entschuldigung, wie komme ich zum Bahnhof?\nB: Gehen Sie geradeaus bis zur Ampel. Biegen Sie dann rechts ab. Der Bahnhof ist gegenüber vom Rathaus.\nA: Vielen Dank!\nB: Bitte, gern geschehen.',
      'notes', jsonb_build_array(
        '"Wie komme ich zum Bahnhof?" uses "zum" because "der Bahnhof" is masculine.',
        'Both of B''s instructions use the formal imperative with "Sie": "Gehen Sie ..." and "Biegen Sie ... ab."',
        '"gegenüber vom Rathaus" is a fixed, commonly used way to say "opposite the city hall".'
      )
    ), null, null, 0, 2, 'published'),

  (v_lesson, 'vocabulary', 'flashcard_set', 'teach', 'Review directions vocabulary', null,
    jsonb_build_object('vocabulary_ids', (select jsonb_agg(id) from public.vocabulary where lesson_id = v_lesson)), null, null, 5, 3, 'published'),

  (v_lesson, 'grammar', 'multiple_choice', 'guided_practice', 'Wie fragt man nach dem Weg zum Bahnhof?', 'How do you ask for the way to the train station?',
    jsonb_build_object('question', 'Wie fragt man nach dem Weg zum Bahnhof?', 'options', jsonb_build_array('Wie komme ich zum Bahnhof?', 'Wie heißt du?', 'Was kostet das?', 'Wie spät ist es?')),
    jsonb_build_object('index', 0), null, 10, 4, 'published'),

  (v_lesson, 'grammar', 'fill_blank', 'guided_practice', 'Komplettiere: Gehen Sie ___ bis zur Ampel.', 'Complete the sentence: Gehen Sie ___ bis zur Ampel. (straight ahead)',
    jsonb_build_object('sentence', 'Gehen Sie ___ bis zur Ampel.', 'hint', 'straight ahead'),
    jsonb_build_object('accepted', jsonb_build_array('geradeaus')), null, 10, 5, 'published'),

  (v_lesson, 'grammar', 'sentence_order', 'guided_practice', 'Bring die Wörter in die richtige Reihenfolge.', 'Put the words in the correct order.',
    jsonb_build_object('words', jsonb_build_array('Biegen', 'Sie', 'rechts', 'ab.')),
    jsonb_build_object('sentence', 'Biegen Sie rechts ab.'), 'The separable verb prefix "ab" moves to the end, even in a command.', 10, 6, 'published');

  insert into public.curriculum_resources (lesson_id, title, url, provider, description, resource_type) values
  (v_lesson, 'Nicos Weg A1 - Wegbeschreibung', 'https://learngerman.dw.com/de/nicos-weg/c-36519697', 'DW Nicos Weg', 'Free beginner episodes on asking for and giving directions.', 'video'),
  (v_lesson, 'VHS-Lernportal - im Alltag unterwegs', 'https://www.vhs-lernportal.de/', 'VHS-Lernportal', 'Free practice unit on everyday navigation and directions.', 'external_link');

  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod, 'Directions and Navigation: Put It Into Practice (Part 2 of 2)',
      'Ask for and give directions around a town using the formal imperative, "zum/zur", and words for turning, straight ahead, and location.',
      array['reading','listening','writing','speaking'], 2, 'published', 20)
    returning id into v_lesson;

  insert into public.exercises (lesson_id, skill, type, stage, prompt, prompt_en, content, correct_answer, explanation, points, sort_order, status)
  values
  (v_lesson, 'reading', 'reading_comprehension', 'independent_practice', 'Lies den Dialog und beantworte die Fragen.', 'Read the dialogue and answer the questions.',
    jsonb_build_object(
      'passage', E'A: Entschuldigung, wie komme ich zum Bahnhof?\nB: Gehen Sie geradeaus bis zur Ampel. Biegen Sie dann rechts ab. Der Bahnhof ist gegenüber vom Rathaus.\nA: Vielen Dank!\nB: Bitte, gern geschehen.',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Wohin möchte Person A gehen?', 'options', jsonb_build_array('zum Bahnhof', 'zum Rathaus', 'zur Bank'), 'answerIndex', 0),
        jsonb_build_object('q', 'In welche Richtung soll Person A an der Ampel abbiegen?', 'options', jsonb_build_array('links', 'rechts', 'geradeaus'), 'answerIndex', 1)
      )
    ), null, null, 15, 7, 'published'),

  (v_lesson, 'listening', 'listening_comprehension', 'independent_practice', 'Hör zu und beantworte die Fragen.', 'Listen and answer the questions.',
    jsonb_build_object(
      'transcript', 'Gehen Sie geradeaus und nehmen Sie die zweite Straße links. Die Bank ist an der Ecke, gegenüber vom Bahnhof.',
      'ttsLang', 'de-DE',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Welche Straße soll man nehmen?', 'options', jsonb_build_array('die erste', 'die zweite', 'die dritte'), 'answerIndex', 1),
        jsonb_build_object('q', 'Wo ist die Bank?', 'options', jsonb_build_array('geradeaus', 'an der Ecke', 'zwischen der Schule und dem Rathaus'), 'answerIndex', 1)
      )
    ), null, null, 10, 8, 'published'),

  (v_lesson, 'writing', 'writing_prompt', 'assessment', 'Schreib eine Wegbeschreibung (4-5 Sätze).', 'Write directions from your home to a place in your city (4-5 sentences).',
    jsonb_build_object(
      'instructions', 'Write 4-5 sentences giving directions from your home to somewhere in your city, using the formal imperative and at least one direction word.',
      'referenceAnswer', 'Gehen Sie geradeaus bis zur Kreuzung. Biegen Sie dann links ab. Die Bank ist an der Ecke, gegenüber vom Rathaus. Vielen Dank!',
      'rubric', jsonb_build_array('Uses the formal imperative (verb + Sie)', 'Includes at least one direction word (links/rechts/geradeaus)', 'Uses "zum" or "zur" correctly', 'At least 4 complete sentences')
    ), null, null, 15, 9, 'published'),

  (v_lesson, 'speaking', 'speaking_prompt', 'assessment', 'Rollenspiel: Frag nach dem Weg und gib Anweisungen.', 'Roleplay: ask for and give directions.',
    jsonb_build_object(
      'instructions', 'With a partner (or alone, speaking aloud), one person asks the way to a place in town, and the other gives directions using the formal imperative.',
      'modelDialogue', E'A: Entschuldigung, wie komme ich zur Bank?\nB: Gehen Sie geradeaus und biegen Sie an der Ampel rechts ab. Die Bank ist gegenüber vom Rathaus.\nA: Vielen Dank!',
      'modelDialogueEn', E'A: Excuse me, how do I get to the bank?\nB: Go straight ahead and turn right at the traffic light. The bank is opposite the city hall.\nA: Thank you very much!',
      'rubric', jsonb_build_array('Correctly asks "Wie komme ich zum/zur ...?"', 'Uses the formal imperative to give directions', 'At least one direction word used correctly', 'Natural pronunciation of "ch" and "ü" sounds')
    ), null, 'Self-assessment only: browser speech recognition is not a validated pronunciation grader in this app.', 15, 10, 'published');

  -- =====================================================================
  -- WEEK 8: Public transportation
  -- =====================================================================
  select id into v_mod from public.modules where course_id = v_course_id and week_number = 8;

  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod, 'Public Transportation: Learn the Basics (Part 1 of 2)',
      'Learn the modal verb "müssen" and separable verbs like "umsteigen", "abfahren", and "ankommen".',
      array['vocabulary','grammar'], 1, 'published', 15)
    returning id into v_lesson;

  insert into public.vocabulary (language_id, german_word, article, plural_form, english_meaning, example_sentence_de, example_sentence_en, cefr_level_id, lesson_id)
    values
    (v_lang_id, 'der Bus', null, 'die Busse', 'bus', 'Der Bus fährt um 14:15 Uhr ab.', 'The bus departs at 2:15 PM.', v_a1_id, v_lesson),
    (v_lang_id, 'die U-Bahn', null, 'die U-Bahnen', 'subway', 'Ich fahre mit der U-Bahn zur Arbeit.', 'I take the subway to work.', v_a1_id, v_lesson),
    (v_lang_id, 'die Straßenbahn', null, 'die Straßenbahnen', 'tram', 'Die Straßenbahn hält hier nicht.', 'The tram doesn''t stop here.', v_a1_id, v_lesson),
    (v_lang_id, 'die Fahrkarte', null, 'die Fahrkarten', 'ticket', 'Muss ich eine neue Fahrkarte kaufen?', 'Do I need to buy a new ticket?', v_a1_id, v_lesson),
    (v_lang_id, 'der Fahrplan', null, 'die Fahrpläne', 'timetable', 'Der Fahrplan hängt an der Haltestelle.', 'The timetable is posted at the stop.', v_a1_id, v_lesson),
    (v_lang_id, 'die Haltestelle', null, 'die Haltestellen', 'stop (bus/tram)', 'Sie müssen an der Haltestelle "Markt" umsteigen.', 'You have to change at the "Markt" stop.', v_a1_id, v_lesson),
    (v_lang_id, 'umsteigen', null, null, 'to change / transfer', 'Ich steige am Hauptbahnhof um.', 'I transfer at the main station.', v_a1_id, v_lesson),
    (v_lang_id, 'abfahren', null, null, 'to depart', 'Der Zug fährt um neun Uhr ab.', 'The train departs at nine o''clock.', v_a1_id, v_lesson),
    (v_lang_id, 'ankommen', null, null, 'to arrive', 'Wann kommt der Bus an?', 'When does the bus arrive?', v_a1_id, v_lesson),
    (v_lang_id, 'müssen', null, null, 'must / to have to (modal verb)', 'Ich muss den Bus nehmen.', 'I have to take the bus.', v_a1_id, v_lesson),
    (v_lang_id, 'die Verspätung', null, 'die Verspätungen', 'delay', 'Der Zug hat zehn Minuten Verspätung.', 'The train is running ten minutes late.', v_a1_id, v_lesson);

  insert into public.exercises (lesson_id, skill, type, stage, prompt, prompt_en, content, correct_answer, explanation, points, sort_order, status)
  values
  (v_lesson, 'grammar', 'explanation', 'teach', 'Grammar focus: the modal verb "müssen" and separable transport verbs', null,
    jsonb_build_object(
      'body', 'Modal verbs like "müssen" (must/have to) send the main verb to the infinitive and push it to the end of the sentence: "Ich muss den Bus nehmen" (I have to take the bus) -- "muss" takes position two, "nehmen" goes last. "müssen" conjugates: ich muss, du musst, er/sie/es muss, wir müssen, ihr müsst, sie/Sie müssen. "umsteigen" (to transfer), "abfahren" (to depart) and "ankommen" (to arrive) are all separable, so their prefixes move to the end exactly like "aufstehen" did in Week 6: "Der Zug kommt um zehn Uhr an."',
      'examples', jsonb_build_array(
        jsonb_build_object('de', 'Ich muss den Bus nehmen.', 'en', 'I have to take the bus. ("nehmen" moves to the end)'),
        jsonb_build_object('de', 'Sie müssen an der Haltestelle "Markt" umsteigen.', 'en', 'You have to change at the "Markt" stop.'),
        jsonb_build_object('de', 'Der Zug hat zehn Minuten Verspätung.', 'en', 'The train is running ten minutes late.')
      )
    ), null, null, 0, 1, 'published'),

  (v_lesson, 'reading', 'explanation', 'demonstrate', 'Worked example: asking about a bus connection', null,
    jsonb_build_object(
      'worked_example', E'A: Entschuldigung, wann fährt der nächste Bus zum Stadtzentrum?\nB: Der Bus fährt um 14:15 Uhr ab. Sie müssen an der Haltestelle "Markt" umsteigen.\nA: Muss ich eine neue Fahrkarte kaufen?\nB: Nein, die Fahrkarte gilt für die ganze Fahrt.',
      'notes', jsonb_build_array(
        '"Sie müssen ... umsteigen" puts the modal "müssen" in position two and sends "umsteigen" to the end.',
        '"Muss ich ...?" shows the modal moving to the front for a yes/no question, just like other verbs do.',
        'B''s last answer uses "gilt" (is valid) -- a new word worth recognizing in context, even without memorizing it today.'
      )
    ), null, null, 0, 2, 'published'),

  (v_lesson, 'vocabulary', 'flashcard_set', 'teach', 'Review public transportation vocabulary', null,
    jsonb_build_object('vocabulary_ids', (select jsonb_agg(id) from public.vocabulary where lesson_id = v_lesson)), null, null, 5, 3, 'published'),

  (v_lesson, 'grammar', 'multiple_choice', 'guided_practice', 'Welche Form von "müssen" passt zu "ich"?', 'Which form of "müssen" goes with "ich"?',
    jsonb_build_object('question', 'Welche Form von "müssen" passt zu "ich"?', 'options', jsonb_build_array('muss', 'musst', 'müssen', 'müsst')),
    jsonb_build_object('index', 0), null, 10, 4, 'published'),

  (v_lesson, 'grammar', 'fill_blank', 'guided_practice', 'Komplettiere: Ich ___ den Bus nehmen. (müssen)', 'Complete the sentence: Ich ___ den Bus nehmen. (the modal verb "must")',
    jsonb_build_object('sentence', 'Ich ___ den Bus nehmen.', 'hint', 'müssen, ich-form'),
    jsonb_build_object('accepted', jsonb_build_array('muss')), null, 10, 5, 'published'),

  (v_lesson, 'grammar', 'sentence_order', 'guided_practice', 'Bring die Wörter in die richtige Reihenfolge.', 'Put the words in the correct order.',
    jsonb_build_object('words', jsonb_build_array('Der', 'Zug', 'kommt', 'um', 'zehn', 'Uhr', 'an.')),
    jsonb_build_object('sentence', 'Der Zug kommt um zehn Uhr an.'), 'The separable verb "ankommen" sends "an" to the end.', 10, 6, 'published');

  insert into public.curriculum_resources (lesson_id, title, url, provider, description, resource_type) values
  (v_lesson, 'Nicos Weg A1 - Unterwegs mit Bus und Bahn', 'https://learngerman.dw.com/de/nicos-weg/c-36519697', 'DW Nicos Weg', 'Free beginner episodes on public transportation.', 'video'),
  (v_lesson, 'Easy German - Verkehr in deutschen Städten', 'https://www.youtube.com/@EasyGerman', 'Easy German', 'Native speaker interviews about getting around German cities, with subtitles.', 'video');

  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod, 'Public Transportation: Put It Into Practice (Part 2 of 2)',
      'Talk about buses, trains, and trams using the modal verb "müssen" and separable verbs like "umsteigen", "abfahren", and "ankommen".',
      array['reading','listening','writing','speaking'], 2, 'published', 20)
    returning id into v_lesson;

  insert into public.exercises (lesson_id, skill, type, stage, prompt, prompt_en, content, correct_answer, explanation, points, sort_order, status)
  values
  (v_lesson, 'reading', 'reading_comprehension', 'independent_practice', 'Lies den Dialog und beantworte die Fragen.', 'Read the dialogue and answer the questions.',
    jsonb_build_object(
      'passage', E'A: Entschuldigung, wann fährt der nächste Bus zum Stadtzentrum?\nB: Der Bus fährt um 14:15 Uhr ab. Sie müssen an der Haltestelle "Markt" umsteigen.\nA: Muss ich eine neue Fahrkarte kaufen?\nB: Nein, die Fahrkarte gilt für die ganze Fahrt.',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Wann fährt der Bus ab?', 'options', jsonb_build_array('um 14:15 Uhr', 'um 10 Uhr', 'um 9 Uhr'), 'answerIndex', 0),
        jsonb_build_object('q', 'Muss Person A eine neue Fahrkarte kaufen?', 'options', jsonb_build_array('Ja', 'Nein', 'Das steht nicht im Text'), 'answerIndex', 1)
      )
    ), null, null, 15, 7, 'published'),

  (v_lesson, 'listening', 'listening_comprehension', 'independent_practice', 'Hör die Durchsage und beantworte die Fragen.', 'Listen to the announcement and answer the questions.',
    jsonb_build_object(
      'transcript', 'Achtung, liebe Fahrgäste: der Zug nach München hat zehn Minuten Verspätung. Er kommt jetzt um 15:25 Uhr an.',
      'ttsLang', 'de-DE',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Wie viele Minuten Verspätung hat der Zug?', 'options', jsonb_build_array('fünf Minuten', 'zehn Minuten', 'fünfzehn Minuten'), 'answerIndex', 1),
        jsonb_build_object('q', 'Um wie viel Uhr kommt der Zug jetzt an?', 'options', jsonb_build_array('um 14:15 Uhr', 'um 15:15 Uhr', 'um 15:25 Uhr'), 'answerIndex', 2)
      )
    ), null, null, 10, 8, 'published'),

  (v_lesson, 'writing', 'writing_prompt', 'assessment', 'Schreib 4-5 Sätze über deinen Arbeitsweg.', 'Write 4-5 sentences about how you get to work or school.',
    jsonb_build_object(
      'instructions', 'Write 4-5 sentences describing how you get to work or school: which transport you use, whether you have to transfer, and when it departs/arrives.',
      'referenceAnswer', 'Ich fahre mit dem Bus zur Arbeit. Der Bus fährt um acht Uhr ab. Ich muss am Hauptbahnhof umsteigen. Normalerweise komme ich um neun Uhr an.',
      'rubric', jsonb_build_array('Uses "müssen" correctly at least once', 'Uses at least one separable verb (umsteigen/abfahren/ankommen)', 'Names at least one form of transport', 'At least 4 complete sentences')
    ), null, null, 15, 9, 'published'),

  (v_lesson, 'speaking', 'speaking_prompt', 'assessment', 'Rollenspiel: Frag nach einer Busverbindung.', 'Roleplay: ask about a bus connection.',
    jsonb_build_object(
      'instructions', 'With a partner (or alone, speaking aloud), one person asks when the next bus/train departs and whether they need to transfer; the other answers.',
      'modelDialogue', E'A: Wann fährt der nächste Bus zum Bahnhof?\nB: Er fährt um ... Uhr ab. Sie müssen an der Haltestelle ... umsteigen.\nA: Vielen Dank!',
      'modelDialogueEn', E'A: When does the next bus to the station leave?\nB: It departs at ... o''clock. You have to transfer at the ... stop.\nA: Thank you very much!',
      'rubric', jsonb_build_array('Correctly asks about departure time', 'Uses "müssen" to mention a transfer', 'At least one separable verb used correctly', 'Natural pronunciation of "ü" and "ch" sounds')
    ), null, 'Self-assessment only: browser speech recognition is not a validated pronunciation grader in this app.', 15, 10, 'published');

  -- =====================================================================
  -- WEEK 9: Family and social communication
  -- =====================================================================
  select id into v_mod from public.modules where course_id = v_course_id and week_number = 9;

  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod, 'Talking About Family: Learn the Basics (Part 1 of 2)',
      'Learn possessive articles (mein/dein/sein/ihr) and the accusative case with "haben".',
      array['vocabulary','grammar'], 1, 'published', 15)
    returning id into v_lesson;

  insert into public.vocabulary (language_id, german_word, article, plural_form, english_meaning, example_sentence_de, example_sentence_en, cefr_level_id, lesson_id)
    values
    (v_lang_id, 'die Familie', null, 'die Familien', 'family', 'Das ist meine Familie.', 'This is my family.', v_a1_id, v_lesson),
    (v_lang_id, 'die Mutter', null, 'die Mütter', 'mother', 'Meine Mutter heißt Sabine.', 'My mother is called Sabine.', v_a1_id, v_lesson),
    (v_lang_id, 'der Vater', null, 'die Väter', 'father', 'Mein Vater heißt Peter.', 'My father is called Peter.', v_a1_id, v_lesson),
    (v_lang_id, 'die Eltern', null, null, 'parents', 'Meine Eltern wohnen in Berlin.', 'My parents live in Berlin.', v_a1_id, v_lesson),
    (v_lang_id, 'der Bruder', null, 'die Brüder', 'brother', 'Ich habe einen Bruder.', 'I have a brother.', v_a1_id, v_lesson),
    (v_lang_id, 'die Schwester', null, 'die Schwestern', 'sister', 'Ich habe eine Schwester.', 'I have a sister.', v_a1_id, v_lesson),
    (v_lang_id, 'die Geschwister', null, null, 'siblings', 'Wie viele Geschwister hast du?', 'How many siblings do you have?', v_a1_id, v_lesson),
    (v_lang_id, 'der Sohn', null, 'die Söhne', 'son', 'Ihr Sohn ist noch klein.', 'Her son is still small.', v_a1_id, v_lesson),
    (v_lang_id, 'die Tochter', null, 'die Töchter', 'daughter', 'Seine Tochter studiert in München.', 'His daughter is studying in Munich.', v_a1_id, v_lesson),
    (v_lang_id, 'die Großeltern', null, null, 'grandparents', 'Meine Großeltern wohnen auf dem Land.', 'My grandparents live in the countryside.', v_a1_id, v_lesson),
    (v_lang_id, 'verheiratet', null, null, 'married', 'Meine Schwester ist verheiratet.', 'My sister is married.', v_a1_id, v_lesson),
    (v_lang_id, 'ledig', null, null, 'single (unmarried)', 'Mein Bruder ist noch ledig.', 'My brother is still single.', v_a1_id, v_lesson);

  insert into public.exercises (lesson_id, skill, type, stage, prompt, prompt_en, content, correct_answer, explanation, points, sort_order, status)
  values
  (v_lesson, 'grammar', 'explanation', 'teach', 'Grammar focus: possessive articles and "haben" + accusative', null,
    jsonb_build_object(
      'body', 'Possessive articles -- mein (my), dein (your, informal), sein (his), ihr (her), unser (our), euer (your plural), ihr/Ihr (their/your formal) -- change their ending the same way "ein" does: mein Bruder (masculine, nominative), meine Schwester (feminine), mein Kind (neuter). With "haben" (to have), the thing you have is in the accusative case -- and for masculine nouns only, "ein" becomes "einen": "Ich habe einen Bruder" (not "ein Bruder"). Feminine and neuter stay the same in the accusative: "Ich habe eine Schwester" / "Ich habe ein Kind".',
      'examples', jsonb_build_array(
        jsonb_build_object('de', 'Ich habe einen Bruder und eine Schwester.', 'en', 'I have a brother and a sister. ("einen" for the masculine accusative)'),
        jsonb_build_object('de', 'Mein Vater heißt Peter, meine Mutter heißt Sabine.', 'en', 'My father is called Peter, my mother is called Sabine.'),
        jsonb_build_object('de', 'Ihre Tochter studiert in München.', 'en', 'Her daughter is studying in Munich. ("ihre" agrees with feminine "Tochter")')
      )
    ), null, null, 0, 1, 'published'),

  (v_lesson, 'reading', 'explanation', 'demonstrate', 'Worked example: introducing a family', null,
    jsonb_build_object(
      'worked_example', E'Das ist meine Familie. Mein Vater heißt Peter, meine Mutter heißt Sabine. Ich habe einen Bruder und eine Schwester. Meine Schwester ist verheiratet, und mein Bruder ist noch ledig. Meine Großeltern wohnen auf dem Land.',
      'notes', jsonb_build_array(
        '"meine Familie", "mein Vater", "meine Mutter" all show the possessive "mein-" agreeing with the noun''s gender.',
        '"Ich habe einen Bruder" uses the accusative "einen" because "Bruder" is masculine; "eine Schwester" stays "eine" because "Schwester" is feminine.',
        'verheiratet/ledig describe marital status and come right after "ist", just like other adjectives you''ve already used with "sein".'
      )
    ), null, null, 0, 2, 'published'),

  (v_lesson, 'vocabulary', 'flashcard_set', 'teach', 'Review family vocabulary', null,
    jsonb_build_object('vocabulary_ids', (select jsonb_agg(id) from public.vocabulary where lesson_id = v_lesson)), null, null, 5, 3, 'published'),

  (v_lesson, 'grammar', 'multiple_choice', 'guided_practice', 'Welches Wort passt? "Ich habe ___ Bruder."', 'Which word fits? "Ich habe ___ Bruder." (I have a brother)',
    jsonb_build_object('question', 'Ich habe ___ Bruder.', 'options', jsonb_build_array('einen', 'eine', 'ein', 'der')),
    jsonb_build_object('index', 0), null, 10, 4, 'published'),

  (v_lesson, 'grammar', 'fill_blank', 'guided_practice', 'Komplettiere: Ich habe ___ Schwester. (eine, accusative)', 'Complete the sentence: Ich habe ___ Schwester. (a sister)',
    jsonb_build_object('sentence', 'Ich habe ___ Schwester.', 'hint', 'eine (feminine accusative, same as nominative)'),
    jsonb_build_object('accepted', jsonb_build_array('eine')), null, 10, 5, 'published'),

  (v_lesson, 'grammar', 'sentence_order', 'guided_practice', 'Bring die Wörter in die richtige Reihenfolge.', 'Put the words in the correct order.',
    jsonb_build_object('words', jsonb_build_array('Meine', 'Schwester', 'ist', 'verheiratet.')),
    jsonb_build_object('sentence', 'Meine Schwester ist verheiratet.'), null, 10, 6, 'published');

  insert into public.curriculum_resources (lesson_id, title, url, provider, description, resource_type) values
  (v_lesson, 'Nicos Weg A1 - Familie', 'https://learngerman.dw.com/de/nicos-weg/c-36519697', 'DW Nicos Weg', 'Free beginner episodes on talking about family.', 'video'),
  (v_lesson, 'Netzwerk neu (Klett) - Familie und Possessivartikel', 'https://www.klett-sprachen.de/netzwerk-neu/', 'Netzwerk neu', 'Reference chapter on family vocabulary and possessive articles.', 'external_link');

  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod, 'Talking About Family: Put It Into Practice (Part 2 of 2)',
      'Describe your family using possessive articles (mein/dein/sein/ihr) and the accusative case with "haben".',
      array['reading','listening','writing','speaking'], 2, 'published', 20)
    returning id into v_lesson;

  insert into public.exercises (lesson_id, skill, type, stage, prompt, prompt_en, content, correct_answer, explanation, points, sort_order, status)
  values
  (v_lesson, 'reading', 'reading_comprehension', 'independent_practice', 'Lies den Text und beantworte die Fragen.', 'Read the text and answer the questions.',
    jsonb_build_object(
      'passage', E'Das ist meine Familie. Mein Vater heißt Peter, meine Mutter heißt Sabine. Ich habe einen Bruder und eine Schwester. Meine Schwester ist verheiratet, und mein Bruder ist noch ledig. Meine Großeltern wohnen auf dem Land.',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Wie viele Geschwister hat die Person?', 'options', jsonb_build_array('einen', 'zwei', 'drei'), 'answerIndex', 1),
        jsonb_build_object('q', 'Wer ist verheiratet?', 'options', jsonb_build_array('der Bruder', 'die Schwester', 'die Mutter'), 'answerIndex', 1)
      )
    ), null, null, 15, 7, 'published'),

  (v_lesson, 'listening', 'listening_comprehension', 'independent_practice', 'Hör zu und beantworte die Fragen.', 'Listen and answer the questions.',
    jsonb_build_object(
      'transcript', 'Ich heiße Lena. Meine Eltern heißen Thomas und Claudia. Ich habe einen Bruder. Er ist ledig und wohnt noch bei meinen Eltern.',
      'ttsLang', 'de-DE',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Wie heißen Lenas Eltern?', 'options', jsonb_build_array('Peter und Sabine', 'Thomas und Claudia', 'Anna und Ben'), 'answerIndex', 1),
        jsonb_build_object('q', 'Ist Lenas Bruder verheiratet?', 'options', jsonb_build_array('Ja', 'Nein', 'Das steht nicht im Text'), 'answerIndex', 1)
      )
    ), null, null, 10, 8, 'published'),

  (v_lesson, 'writing', 'writing_prompt', 'assessment', 'Schreib 4-5 Sätze über deine Familie.', 'Write 4-5 sentences about your family.',
    jsonb_build_object(
      'instructions', 'Write 4-5 sentences describing your family: names, how many siblings you have, and whether anyone is married.',
      'referenceAnswer', 'Das ist meine Familie. Mein Vater heißt Karim, meine Mutter heißt Nadia. Ich habe eine Schwester. Meine Schwester ist verheiratet.',
      'rubric', jsonb_build_array('Uses at least two possessive articles correctly (mein/meine)', 'Uses "haben" + accusative correctly (einen/eine) at least once', 'Mentions marital status (verheiratet/ledig)', 'At least 4 complete sentences')
    ), null, null, 15, 9, 'published'),

  (v_lesson, 'speaking', 'speaking_prompt', 'assessment', 'Sprich: Stell deine Familie vor.', 'Speak: introduce your family.',
    jsonb_build_object(
      'instructions', 'Speak aloud (or with a partner): introduce your family -- names, how many siblings, and marital status where relevant.',
      'modelDialogue', E'A: Erzähl mir von deiner Familie.\nB: Das ist meine Familie. Ich habe ... Geschwister. Mein/e ... heißt ... .',
      'modelDialogueEn', E'A: Tell me about your family.\nB: This is my family. I have ... siblings. My ... is called ... .',
      'rubric', jsonb_build_array('Uses possessive articles correctly', 'Uses "haben" + accusative correctly', 'Mentions at least two family members', 'Natural pronunciation of "ü" and "ch" sounds')
    ), null, 'Self-assessment only: browser speech recognition is not a validated pronunciation grader in this app.', 15, 10, 'published');

  -- =====================================================================
  -- WEEK 10: Housing and accommodation
  -- =====================================================================
  select id into v_mod from public.modules where course_id = v_course_id and week_number = 10;

  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod, 'Describing Your Home: Learn the Basics (Part 1 of 2)',
      'Learn "es gibt" (there is/are), rooms vocabulary, and basic adjectives like "groß" and "klein".',
      array['vocabulary','grammar'], 1, 'published', 15)
    returning id into v_lesson;

  insert into public.vocabulary (language_id, german_word, article, plural_form, english_meaning, example_sentence_de, example_sentence_en, cefr_level_id, lesson_id)
    values
    (v_lang_id, 'die Wohnung', null, 'die Wohnungen', 'apartment', 'Meine Wohnung ist klein, aber hell.', 'My apartment is small, but bright.', v_a1_id, v_lesson),
    (v_lang_id, 'das Haus', null, 'die Häuser', 'house', 'Meine Großeltern haben ein Haus.', 'My grandparents have a house.', v_a1_id, v_lesson),
    (v_lang_id, 'das Zimmer', null, 'die Zimmer', 'room', 'Die Wohnung hat drei Zimmer.', 'The apartment has three rooms.', v_a1_id, v_lesson),
    (v_lang_id, 'die Küche', null, 'die Küchen', 'kitchen', 'Es gibt eine Küche und ein Bad.', 'There is a kitchen and a bathroom.', v_a1_id, v_lesson),
    (v_lang_id, 'das Schlafzimmer', null, 'die Schlafzimmer', 'bedroom', 'Das Schlafzimmer ist klein.', 'The bedroom is small.', v_a1_id, v_lesson),
    (v_lang_id, 'das Badezimmer', null, 'die Badezimmer', 'bathroom', 'Das Badezimmer ist neu.', 'The bathroom is new.', v_a1_id, v_lesson),
    (v_lang_id, 'das Wohnzimmer', null, 'die Wohnzimmer', 'living room', 'Im Wohnzimmer gibt es ein Sofa.', 'In the living room there is a sofa.', v_a1_id, v_lesson),
    (v_lang_id, 'der Balkon', null, 'die Balkone', 'balcony', 'Ich habe auch einen Balkon.', 'I also have a balcony.', v_a1_id, v_lesson),
    (v_lang_id, 'die Miete', null, 'die Mieten', 'rent', 'Die Miete ist 650 Euro im Monat.', 'The rent is 650 euros a month.', v_a1_id, v_lesson),
    (v_lang_id, 'groß', null, null, 'big', 'Das Haus ist sehr groß.', 'The house is very big.', v_a1_id, v_lesson),
    (v_lang_id, 'klein', null, null, 'small', 'Meine Wohnung ist klein.', 'My apartment is small.', v_a1_id, v_lesson),
    (v_lang_id, 'hell', null, null, 'bright', 'Das Zimmer ist hell.', 'The room is bright.', v_a1_id, v_lesson),
    (v_lang_id, 'dunkel', null, null, 'dark', 'Die Küche ist leider dunkel.', 'The kitchen is unfortunately dark.', v_a1_id, v_lesson),
    (v_lang_id, 'es gibt', null, null, 'there is / there are', 'Es gibt ein Schlafzimmer und eine Küche.', 'There is one bedroom and a kitchen.', v_a1_id, v_lesson);

  insert into public.exercises (lesson_id, skill, type, stage, prompt, prompt_en, content, correct_answer, explanation, points, sort_order, status)
  values
  (v_lesson, 'grammar', 'explanation', 'teach', 'Grammar focus: "es gibt" and describing rooms', null,
    jsonb_build_object(
      'body', '"Es gibt" (there is / there are) is followed by the accusative case, but works the same for singular and plural: "Es gibt ein Schlafzimmer" (there is one bedroom), "Es gibt zwei Zimmer" (there are two rooms). Simple adjectives like "groß" (big), "klein" (small), "hell" (bright) and "dunkel" (dark) go straight after "ist"/"sind", with no extra ending needed: "Die Wohnung ist klein, aber hell."',
      'examples', jsonb_build_array(
        jsonb_build_object('de', 'Es gibt ein Schlafzimmer, eine Küche und ein Badezimmer.', 'en', 'There is one bedroom, a kitchen, and a bathroom.'),
        jsonb_build_object('de', 'Meine Wohnung ist klein, aber hell.', 'en', 'My apartment is small, but bright.'),
        jsonb_build_object('de', 'Die Miete ist 650 Euro im Monat.', 'en', 'The rent is 650 euros a month.')
      )
    ), null, null, 0, 1, 'published'),

  (v_lesson, 'reading', 'explanation', 'demonstrate', 'Worked example: describing an apartment', null,
    jsonb_build_object(
      'worked_example', E'Meine Wohnung ist klein, aber hell. Es gibt ein Schlafzimmer, eine Küche und ein Badezimmer. Die Miete ist 650 Euro im Monat. Ich habe auch einen Balkon.',
      'notes', jsonb_build_array(
        '"Es gibt ..." lists the rooms without needing a separate verb for each one.',
        '"klein, aber hell" (small, but bright) shows two adjectives contrasted with "aber" (but).',
        '"Ich habe auch einen Balkon" reuses the accusative "einen" from Week 9''s "haben" pattern.'
      )
    ), null, null, 0, 2, 'published'),

  (v_lesson, 'vocabulary', 'flashcard_set', 'teach', 'Review housing vocabulary', null,
    jsonb_build_object('vocabulary_ids', (select jsonb_agg(id) from public.vocabulary where lesson_id = v_lesson)), null, null, 5, 3, 'published'),

  (v_lesson, 'grammar', 'multiple_choice', 'guided_practice', 'Wie sagt man "there is a kitchen" auf Deutsch?', 'How do you say "there is a kitchen" in German?',
    jsonb_build_object('question', 'Wie sagt man "there is a kitchen" auf Deutsch?', 'options', jsonb_build_array('Es gibt eine Küche.', 'Es ist eine Küche.', 'Es hat eine Küche.', 'Das Küche.')),
    jsonb_build_object('index', 0), null, 10, 4, 'published'),

  (v_lesson, 'grammar', 'fill_blank', 'guided_practice', 'Komplettiere: Meine Wohnung ist klein, ___ hell.', 'Complete the sentence: Meine Wohnung ist klein, ___ hell. (but)',
    jsonb_build_object('sentence', 'Meine Wohnung ist klein, ___ hell.', 'hint', 'but'),
    jsonb_build_object('accepted', jsonb_build_array('aber')), null, 10, 5, 'published'),

  (v_lesson, 'grammar', 'sentence_order', 'guided_practice', 'Bring die Wörter in die richtige Reihenfolge.', 'Put the words in the correct order.',
    jsonb_build_object('words', jsonb_build_array('Es', 'gibt', 'ein', 'Schlafzimmer', 'und', 'eine', 'Küche.')),
    jsonb_build_object('sentence', 'Es gibt ein Schlafzimmer und eine Küche.'), null, 10, 6, 'published');

  insert into public.curriculum_resources (lesson_id, title, url, provider, description, resource_type) values
  (v_lesson, 'Nicos Weg A1 - Wohnen', 'https://learngerman.dw.com/de/nicos-weg/c-36519697', 'DW Nicos Weg', 'Free beginner episodes on describing your home.', 'video'),
  (v_lesson, 'VHS-Lernportal - Wohnen und Zimmer', 'https://www.vhs-lernportal.de/', 'VHS-Lernportal', 'Free practice unit on housing vocabulary.', 'external_link');

  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod, 'Describing Your Home: Put It Into Practice (Part 2 of 2)',
      'Describe your home using "es gibt" (there is/are), rooms vocabulary, and basic adjectives like "groß" and "klein".',
      array['reading','listening','pronunciation','writing','speaking'], 2, 'published', 22)
    returning id into v_lesson;

  insert into public.exercises (lesson_id, skill, type, stage, prompt, prompt_en, content, correct_answer, explanation, points, sort_order, status)
  values
  (v_lesson, 'reading', 'reading_comprehension', 'independent_practice', 'Lies den Text und beantworte die Fragen.', 'Read the text and answer the questions.',
    jsonb_build_object(
      'passage', E'Meine Wohnung ist klein, aber hell. Es gibt ein Schlafzimmer, eine Küche und ein Badezimmer. Die Miete ist 650 Euro im Monat. Ich habe auch einen Balkon.',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Wie ist die Wohnung?', 'options', jsonb_build_array('groß und dunkel', 'klein und hell', 'klein und dunkel'), 'answerIndex', 1),
        jsonb_build_object('q', 'Wie viel kostet die Miete?', 'options', jsonb_build_array('450 Euro', '650 Euro', '850 Euro'), 'answerIndex', 1)
      )
    ), null, null, 15, 7, 'published'),

  (v_lesson, 'listening', 'listening_comprehension', 'independent_practice', 'Hör zu und beantworte die Fragen.', 'Listen and answer the questions.',
    jsonb_build_object(
      'transcript', 'Unser Haus ist groß. Es gibt vier Zimmer, eine große Küche und zwei Badezimmer. Das Wohnzimmer ist sehr hell.',
      'ttsLang', 'de-DE',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Wie viele Zimmer gibt es?', 'options', jsonb_build_array('zwei', 'drei', 'vier'), 'answerIndex', 2),
        jsonb_build_object('q', 'Wie ist das Wohnzimmer?', 'options', jsonb_build_array('dunkel', 'hell', 'klein'), 'answerIndex', 1)
      )
    ), null, null, 10, 8, 'published'),

  (v_lesson, 'pronunciation', 'listening_comprehension', 'independent_practice', 'Hör zu: langes "ie" oder kurzes "i"?', 'Listen: the long "ie" sound or the short "i" sound?',
    jsonb_build_object(
      'transcript', 'Miete',
      'ttsLang', 'de-DE',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Welchen Vokal hörst du in "Miete"?', 'options', jsonb_build_array('ein langes "ie" (wie in "Miete", "Bier")', 'ein kurzes "i" (wie in "Mitte", "Zimmer")'), 'answerIndex', 0)
      )
    ), null, 'A genuine minimal-contrast pronunciation drill (docs/A1_SYLLABUS.md Section 3): the long "ie" /iː/ in "Miete" (this lesson''s own vocabulary) versus the short "i" in a near-homograph like "Mitte" or this same lesson''s "Zimmer" -- a classic A1 confusion since both are spelled with "i".', 10, 9, 'published'),

  (v_lesson, 'writing', 'writing_prompt', 'assessment', 'Schreib 4-5 Sätze über deine Wohnung.', 'Write 4-5 sentences about your home.',
    jsonb_build_object(
      'instructions', 'Write 4-5 sentences describing your home: use "es gibt" to list the rooms, and at least one adjective (groß/klein/hell/dunkel).',
      'referenceAnswer', 'Meine Wohnung ist klein, aber hell. Es gibt ein Schlafzimmer, eine Küche und ein Wohnzimmer. Ich habe keinen Balkon.',
      'rubric', jsonb_build_array('Uses "es gibt" correctly at least once', 'Uses at least one adjective (groß/klein/hell/dunkel)', 'Names at least two rooms', 'At least 4 complete sentences')
    ), null, null, 15, 10, 'published'),

  (v_lesson, 'speaking', 'speaking_prompt', 'assessment', 'Sprich: Beschreibe deine Traumwohnung.', 'Speak: describe your dream home.',
    jsonb_build_object(
      'instructions', 'Speak aloud (or with a partner): describe your dream home using "es gibt" and at least two adjectives.',
      'modelDialogue', E'A: Wie sieht deine Traumwohnung aus?\nB: Meine Traumwohnung ist groß und hell. Es gibt ... .',
      'modelDialogueEn', E'A: What does your dream home look like?\nB: My dream home is big and bright. There is ... .',
      'rubric', jsonb_build_array('Uses "es gibt" correctly', 'Uses at least two adjectives', 'Names at least three rooms', 'Natural pronunciation of "ü" and "ch" sounds')
    ), null, 'Self-assessment only: browser speech recognition is not a validated pronunciation grader in this app.', 15, 11, 'published');

  -- =====================================================================
  -- WEEK 11: Appointments
  -- =====================================================================
  select id into v_mod from public.modules where course_id = v_course_id and week_number = 11;

  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod, 'Making Appointments: Learn the Basics (Part 1 of 2)',
      'Learn the modal verbs "können" and "wollen" and time expressions.',
      array['vocabulary','grammar'], 1, 'published', 15)
    returning id into v_lesson;

  insert into public.vocabulary (language_id, german_word, article, plural_form, english_meaning, example_sentence_de, example_sentence_en, cefr_level_id, lesson_id)
    values
    (v_lang_id, 'der Termin', null, 'die Termine', 'appointment', 'Ich möchte einen Termin vereinbaren.', 'I would like to make an appointment.', v_a1_id, v_lesson),
    (v_lang_id, 'vereinbaren', null, null, 'to arrange / schedule', 'Können wir einen Termin vereinbaren?', 'Can we schedule an appointment?', v_a1_id, v_lesson),
    (v_lang_id, 'verschieben', null, null, 'to postpone', 'Ich muss den Termin verschieben.', 'I have to postpone the appointment.', v_a1_id, v_lesson),
    (v_lang_id, 'absagen', null, null, 'to cancel', 'Ich muss meinen Termin leider absagen.', 'I unfortunately have to cancel my appointment.', v_a1_id, v_lesson),
    (v_lang_id, 'der Kalender', null, 'die Kalender', 'calendar', 'Ich schaue in meinen Kalender.', 'I''ll check my calendar.', v_a1_id, v_lesson),
    (v_lang_id, 'Zeit haben', null, null, 'to have time', 'Haben Sie am Montag Zeit?', 'Do you have time on Monday?', v_a1_id, v_lesson),
    (v_lang_id, 'passen', null, null, 'to suit / fit (a time)', 'Das passt mir gut.', 'That suits me well.', v_a1_id, v_lesson),
    (v_lang_id, 'können', null, null, 'can / to be able to (modal verb)', 'Kann ich am Montag kommen?', 'Can I come on Monday?', v_a1_id, v_lesson),
    (v_lang_id, 'wollen', null, null, 'to want to (modal verb)', 'Ich will den Termin lieber verschieben.', 'I would rather postpone the appointment.', v_a1_id, v_lesson),
    (v_lang_id, 'leider', null, null, 'unfortunately', 'Montag ist leider voll.', 'Unfortunately Monday is full.', v_a1_id, v_lesson);

  insert into public.exercises (lesson_id, skill, type, stage, prompt, prompt_en, content, correct_answer, explanation, points, sort_order, status)
  values
  (v_lesson, 'grammar', 'explanation', 'teach', 'Grammar focus: the modal verbs "können" and "wollen"', null,
    jsonb_build_object(
      'body', '"können" (can/to be able to) and "wollen" (to want to) behave exactly like "müssen" from Week 8: they take position two and send the main verb''s infinitive to the end. "können" conjugates: ich kann, du kannst, er/sie/es kann, wir können, ihr könnt, sie/Sie können. "wollen" conjugates: ich will, du willst, er/sie/es will, wir wollen, ihr wollt, sie/Sie wollen. To ask if someone is free, German asks "Haben Sie Zeit?" (do you have time) rather than a literal "are you free".',
      'examples', jsonb_build_array(
        jsonb_build_object('de', 'Kann ich am Montag kommen?', 'en', 'Can I come on Monday? ("kommen" moves to the end)'),
        jsonb_build_object('de', 'Ich will den Termin lieber verschieben.', 'en', 'I would rather postpone the appointment.'),
        jsonb_build_object('de', 'Haben Sie am Montag Zeit?', 'en', 'Do you have time on Monday?')
      )
    ), null, null, 0, 1, 'published'),

  (v_lesson, 'reading', 'explanation', 'demonstrate', 'Worked example: making a doctor''s appointment', null,
    jsonb_build_object(
      'worked_example', E'A: Guten Tag, ich möchte einen Termin vereinbaren.\nB: Wann passt es Ihnen?\nA: Kann ich am Montag kommen?\nB: Montag ist leider voll. Geht es am Dienstag um 10 Uhr?\nA: Ja, das passt gut. Vielen Dank!',
      'notes', jsonb_build_array(
        '"Kann ich am Montag kommen?" puts "kann" in position two and "kommen" at the end.',
        '"Montag ist leider voll" is a polite, common way to say a day is fully booked.',
        '"Das passt gut" (that suits well) is a natural way to confirm a time, instead of just "ja".'
      )
    ), null, null, 0, 2, 'published'),

  (v_lesson, 'vocabulary', 'flashcard_set', 'teach', 'Review appointment vocabulary', null,
    jsonb_build_object('vocabulary_ids', (select jsonb_agg(id) from public.vocabulary where lesson_id = v_lesson)), null, null, 5, 3, 'published'),

  (v_lesson, 'grammar', 'multiple_choice', 'guided_practice', 'Welche Form von "können" passt zu "ich"?', 'Which form of "können" goes with "ich"?',
    jsonb_build_object('question', 'Welche Form von "können" passt zu "ich"?', 'options', jsonb_build_array('kann', 'kannst', 'können', 'könnt')),
    jsonb_build_object('index', 0), null, 10, 4, 'published'),

  (v_lesson, 'grammar', 'fill_blank', 'guided_practice', 'Komplettiere: ___ Sie am Montag Zeit? (haben)', 'Complete the sentence: ___ Sie am Montag Zeit? (do you have time)',
    jsonb_build_object('sentence', '___ Sie am Montag Zeit?', 'hint', 'haben, Sie-form'),
    jsonb_build_object('accepted', jsonb_build_array('Haben')), null, 10, 5, 'published'),

  (v_lesson, 'grammar', 'sentence_order', 'guided_practice', 'Bring die Wörter in die richtige Reihenfolge.', 'Put the words in the correct order.',
    jsonb_build_object('words', jsonb_build_array('Kann', 'ich', 'am', 'Montag', 'kommen?')),
    jsonb_build_object('sentence', 'Kann ich am Montag kommen?'), 'The modal "kann" takes position two and "kommen" moves to the end.', 10, 6, 'published');

  insert into public.curriculum_resources (lesson_id, title, url, provider, description, resource_type) values
  (v_lesson, 'Nicos Weg A1 - Termine', 'https://learngerman.dw.com/de/nicos-weg/c-36519697', 'DW Nicos Weg', 'Free beginner episodes on making appointments.', 'video'),
  (v_lesson, 'VHS-Lernportal - Termine vereinbaren', 'https://www.vhs-lernportal.de/', 'VHS-Lernportal', 'Free practice unit on scheduling and appointments.', 'external_link');

  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod, 'Making Appointments: Put It Into Practice (Part 2 of 2)',
      'Make, confirm, and change appointments using the modal verbs "können" and "wollen" and time expressions.',
      array['reading','listening','writing','speaking'], 2, 'published', 20)
    returning id into v_lesson;

  insert into public.exercises (lesson_id, skill, type, stage, prompt, prompt_en, content, correct_answer, explanation, points, sort_order, status)
  values
  (v_lesson, 'reading', 'reading_comprehension', 'independent_practice', 'Lies den Dialog und beantworte die Fragen.', 'Read the dialogue and answer the questions.',
    jsonb_build_object(
      'passage', E'A: Guten Tag, ich möchte einen Termin vereinbaren.\nB: Wann passt es Ihnen?\nA: Kann ich am Montag kommen?\nB: Montag ist leider voll. Geht es am Dienstag um 10 Uhr?\nA: Ja, das passt gut. Vielen Dank!',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Welcher Tag ist voll?', 'options', jsonb_build_array('Montag', 'Dienstag', 'Mittwoch'), 'answerIndex', 0),
        jsonb_build_object('q', 'Um wie viel Uhr ist der neue Termin?', 'options', jsonb_build_array('um 9 Uhr', 'um 10 Uhr', 'um 11 Uhr'), 'answerIndex', 1)
      )
    ), null, null, 15, 7, 'published'),

  (v_lesson, 'listening', 'listening_comprehension', 'independent_practice', 'Hör die Nachricht und beantworte die Fragen.', 'Listen to the voicemail and answer the questions.',
    jsonb_build_object(
      'transcript', 'Guten Tag, hier ist Frau Weber. Ich muss meinen Termin am Mittwoch leider absagen. Können wir einen neuen Termin für nächste Woche vereinbaren?',
      'ttsLang', 'de-DE',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Was möchte Frau Weber tun?', 'options', jsonb_build_array('einen Termin vereinbaren', 'einen Termin absagen', 'zum Arzt gehen'), 'answerIndex', 1),
        jsonb_build_object('q', 'Für wann möchte sie einen neuen Termin?', 'options', jsonb_build_array('heute', 'morgen', 'nächste Woche'), 'answerIndex', 2)
      )
    ), null, null, 10, 8, 'published'),

  (v_lesson, 'writing', 'writing_prompt', 'assessment', 'Schreib eine E-Mail: Bitte um einen Termin.', 'Write an email requesting an appointment.',
    jsonb_build_object(
      'instructions', 'Write a short email (4-5 sentences) requesting an appointment: say what you need, propose a day, and ask if it suits.',
      'referenceAnswer', 'Guten Tag, ich möchte einen Termin vereinbaren. Kann ich am Freitag kommen? Passt es Ihnen um 14 Uhr? Vielen Dank im Voraus.',
      'rubric', jsonb_build_array('Uses "können" or "wollen" correctly at least once', 'Proposes a specific day and/or time', 'Uses polite closing language', 'At least 4 complete sentences')
    ), null, null, 15, 9, 'published'),

  (v_lesson, 'speaking', 'speaking_prompt', 'assessment', 'Rollenspiel: Vereinbare oder verschiebe einen Termin.', 'Roleplay: make or reschedule an appointment.',
    jsonb_build_object(
      'instructions', 'With a partner (or alone, speaking aloud), roleplay calling to make an appointment, or to reschedule one that no longer works for you.',
      'modelDialogue', E'A: Ich möchte einen Termin vereinbaren.\nB: Wann passt es Ihnen?\nA: Kann ich am ... kommen?\nB: Ja, das passt. / Das geht leider nicht, aber ... geht.',
      'modelDialogueEn', E'A: I would like to make an appointment.\nB: When suits you?\nA: Can I come on ...?\nB: Yes, that works. / That doesn''t work, but ... does.',
      'rubric', jsonb_build_array('Uses "können" correctly to ask about availability', 'Proposes and/or confirms a specific day/time', 'Responds naturally to a scheduling conflict', 'Natural pronunciation of "ch" and "ü" sounds')
    ), null, 'Self-assessment only: browser speech recognition is not a validated pronunciation grader in this app.', 15, 10, 'published');

  -- =====================================================================
  -- WEEK 12: Everyday needs and health-related vocabulary
  -- =====================================================================
  select id into v_mod from public.modules where course_id = v_course_id and week_number = 12;

  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod, 'Health and How You Feel: Learn the Basics (Part 1 of 2)',
      'Learn "weh tun" and the reflexive verb "sich fühlen" for describing symptoms and feelings.',
      array['vocabulary','grammar'], 1, 'published', 15)
    returning id into v_lesson;

  insert into public.vocabulary (language_id, german_word, article, plural_form, english_meaning, example_sentence_de, example_sentence_en, cefr_level_id, lesson_id)
    values
    (v_lang_id, 'der Kopf', null, 'die Köpfe', 'head', 'Mein Kopf tut weh.', 'My head hurts.', v_a1_id, v_lesson),
    (v_lang_id, 'der Bauch', null, 'die Bäuche', 'stomach', 'Mein Bauch tut weh.', 'My stomach hurts.', v_a1_id, v_lesson),
    (v_lang_id, 'der Hals', null, 'die Hälse', 'throat', 'Ich habe Halsschmerzen.', 'I have a sore throat.', v_a1_id, v_lesson),
    (v_lang_id, 'der Rücken', null, 'die Rücken', 'back', 'Mein Rücken tut weh.', 'My back hurts.', v_a1_id, v_lesson),
    (v_lang_id, 'weh tun', null, null, 'to hurt', 'Mein Kopf tut weh.', 'My head hurts.', v_a1_id, v_lesson),
    (v_lang_id, 'krank', null, null, 'sick', 'Ich bin heute krank.', 'I am sick today.', v_a1_id, v_lesson),
    (v_lang_id, 'gesund', null, null, 'healthy', 'Morgen bin ich wieder gesund.', 'Tomorrow I will be healthy again.', v_a1_id, v_lesson),
    (v_lang_id, 'die Schmerzen', null, null, 'pain', 'Ich habe Schmerzen im Rücken.', 'I have pain in my back.', v_a1_id, v_lesson),
    (v_lang_id, 'der Arzt', null, 'die Ärzte', 'doctor (male/general)', 'Du musst zum Arzt gehen.', 'You have to go to the doctor.', v_a1_id, v_lesson),
    (v_lang_id, 'die Apotheke', null, 'die Apotheken', 'pharmacy', 'Ich gehe in die Apotheke.', 'I am going to the pharmacy.', v_a1_id, v_lesson),
    (v_lang_id, 'die Tablette', null, 'die Tabletten', 'pill / tablet', 'Nimm eine Tablette gegen die Schmerzen.', 'Take a pill for the pain.', v_a1_id, v_lesson),
    (v_lang_id, 'sich fühlen', null, null, 'to feel (reflexive)', 'Wie fühlst du dich?', 'How do you feel?', v_a1_id, v_lesson);

  insert into public.exercises (lesson_id, skill, type, stage, prompt, prompt_en, content, correct_answer, explanation, points, sort_order, status)
  values
  (v_lesson, 'grammar', 'explanation', 'teach', 'Grammar focus: "weh tun" and the reflexive verb "sich fühlen"', null,
    jsonb_build_object(
      'body', '"weh tun" (to hurt) is used with a possessive and the body part as the subject: "Mein Kopf tut weh" (literally "my head does hurt"). "sich fühlen" (to feel) is reflexive -- it needs a reflexive pronoun matching the subject: ich fühle mich, du fühlst dich, er/sie/es fühlt sich, wir fühlen uns, ihr fühlt euch, sie/Sie fühlen sich. "müssen" from Week 8 comes back here for health advice: "Du musst zum Arzt gehen."',
      'examples', jsonb_build_array(
        jsonb_build_object('de', 'Mein Kopf tut weh.', 'en', 'My head hurts.'),
        jsonb_build_object('de', 'Wie fühlst du dich?', 'en', 'How do you feel? ("dich" matches "du")'),
        jsonb_build_object('de', 'Du musst zum Arzt gehen.', 'en', 'You have to go to the doctor.')
      )
    ), null, null, 0, 1, 'published'),

  (v_lesson, 'reading', 'explanation', 'demonstrate', 'Worked example: describing how you feel', null,
    jsonb_build_object(
      'worked_example', E'A: Wie fühlst du dich?\nB: Nicht so gut. Mein Kopf tut weh und ich habe Halsschmerzen.\nA: Das tut mir leid. Du musst zum Arzt gehen.\nB: Ja, ich gehe heute noch in die Apotheke.',
      'notes', jsonb_build_array(
        '"Wie fühlst du dich?" uses the reflexive pronoun "dich", matching "du".',
        '"Das tut mir leid" (I''m sorry / that''s a shame) is a fixed sympathetic phrase, worth learning as a whole.',
        '"Du musst zum Arzt gehen" reuses "müssen" + "zum" (zu + dem) from Weeks 7-8.'
      )
    ), null, null, 0, 2, 'published'),

  (v_lesson, 'vocabulary', 'flashcard_set', 'teach', 'Review health vocabulary', null,
    jsonb_build_object('vocabulary_ids', (select jsonb_agg(id) from public.vocabulary where lesson_id = v_lesson)), null, null, 5, 3, 'published'),

  (v_lesson, 'grammar', 'multiple_choice', 'guided_practice', 'Wie fragt man "How do you feel?" auf Deutsch?', 'How do you ask "How do you feel?" in German?',
    jsonb_build_object('question', 'Wie fragt man "How do you feel?" auf Deutsch?', 'options', jsonb_build_array('Wie fühlst du dich?', 'Wie heißt du?', 'Wie spät ist es?', 'Wie alt bist du?')),
    jsonb_build_object('index', 0), null, 10, 4, 'published'),

  (v_lesson, 'grammar', 'fill_blank', 'guided_practice', 'Komplettiere: Mein Kopf tut ___.', 'Complete the sentence: Mein Kopf tut ___. (hurts)',
    jsonb_build_object('sentence', 'Mein Kopf tut ___.', 'hint', 'weh tun'),
    jsonb_build_object('accepted', jsonb_build_array('weh')), null, 10, 5, 'published'),

  (v_lesson, 'grammar', 'sentence_order', 'guided_practice', 'Bring die Wörter in die richtige Reihenfolge.', 'Put the words in the correct order.',
    jsonb_build_object('words', jsonb_build_array('Du', 'musst', 'zum', 'Arzt', 'gehen.')),
    jsonb_build_object('sentence', 'Du musst zum Arzt gehen.'), null, 10, 6, 'published');

  insert into public.curriculum_resources (lesson_id, title, url, provider, description, resource_type) values
  (v_lesson, 'Nicos Weg A1 - Beim Arzt', 'https://learngerman.dw.com/de/nicos-weg/c-36519697', 'DW Nicos Weg', 'Free beginner episodes on health and visiting the doctor.', 'video'),
  (v_lesson, 'Netzwerk neu (Klett) - Gesundheit und Körperteile', 'https://www.klett-sprachen.de/netzwerk-neu/', 'Netzwerk neu', 'Reference chapter on health vocabulary and body parts.', 'external_link');

  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod, 'Health and How You Feel: Put It Into Practice (Part 2 of 2)',
      'Describe symptoms and how you feel using "weh tun" and "sich fühlen", and talk about visiting a doctor or pharmacy.',
      array['reading','listening','writing','speaking'], 2, 'published', 20)
    returning id into v_lesson;

  insert into public.exercises (lesson_id, skill, type, stage, prompt, prompt_en, content, correct_answer, explanation, points, sort_order, status)
  values
  (v_lesson, 'reading', 'reading_comprehension', 'independent_practice', 'Lies den Dialog und beantworte die Fragen.', 'Read the dialogue and answer the questions.',
    jsonb_build_object(
      'passage', E'A: Wie fühlst du dich?\nB: Nicht so gut. Mein Kopf tut weh und ich habe Halsschmerzen.\nA: Das tut mir leid. Du musst zum Arzt gehen.\nB: Ja, ich gehe heute noch in die Apotheke.',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Was tut Person B weh?', 'options', jsonb_build_array('der Bauch', 'der Kopf', 'der Rücken'), 'answerIndex', 1),
        jsonb_build_object('q', 'Wohin geht Person B?', 'options', jsonb_build_array('zum Arzt', 'in die Apotheke', 'zur Arbeit'), 'answerIndex', 1)
      )
    ), null, null, 15, 7, 'published'),

  (v_lesson, 'listening', 'listening_comprehension', 'independent_practice', 'Hör zu und beantworte die Fragen.', 'Listen and answer the questions.',
    jsonb_build_object(
      'transcript', 'Ich fühle mich heute nicht gut. Mein Bauch tut weh und ich bin müde. Ich glaube, ich bin krank. Ich bleibe heute zu Hause.',
      'ttsLang', 'de-DE',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Was tut der Person weh?', 'options', jsonb_build_array('der Kopf', 'der Bauch', 'der Hals'), 'answerIndex', 1),
        jsonb_build_object('q', 'Was macht die Person heute?', 'options', jsonb_build_array('arbeiten', 'zu Hause bleiben', 'zum Arzt gehen'), 'answerIndex', 1)
      )
    ), null, null, 10, 8, 'published'),

  (v_lesson, 'writing', 'writing_prompt', 'assessment', 'Schreib 4-5 Sätze: Wie fühlst du dich heute?', 'Write 4-5 sentences: how do you feel today?',
    jsonb_build_object(
      'instructions', 'Write 4-5 sentences describing how you feel today, using "sich fühlen" and "weh tun" if relevant, and say what you should do about it.',
      'referenceAnswer', 'Ich fühle mich heute nicht so gut. Mein Kopf tut weh und ich bin müde. Ich muss früh schlafen gehen. Morgen bin ich bestimmt wieder gesund.',
      'rubric', jsonb_build_array('Uses "sich fühlen" correctly at least once', 'Uses "weh tun" or names a symptom', 'Uses "müssen" to suggest what to do', 'At least 4 complete sentences')
    ), null, null, 15, 9, 'published'),

  (v_lesson, 'speaking', 'speaking_prompt', 'assessment', 'Rollenspiel: In der Apotheke.', 'Roleplay: at the pharmacy.',
    jsonb_build_object(
      'instructions', 'With a partner (or alone, speaking aloud), roleplay describing your symptoms at a pharmacy and asking for advice.',
      'modelDialogue', E'A: Guten Tag, wie fühlen Sie sich?\nB: Nicht so gut. Mein ... tut weh.\nA: Nehmen Sie diese Tablette. Gute Besserung!',
      'modelDialogueEn', E'A: Hello, how do you feel?\nB: Not so good. My ... hurts.\nA: Take this pill. Get well soon!',
      'rubric', jsonb_build_array('Correctly names a symptom (weh tun or a body part)', 'Uses "sich fühlen" correctly', 'Responds naturally to the advice given', 'Natural pronunciation of "ü" and "ch" sounds')
    ), null, 'Self-assessment only: browser speech recognition is not a validated pronunciation grader in this app.', 15, 10, 'published');

  -- =====================================================================
  -- WEEK 13: Education and professions
  -- =====================================================================
  select id into v_mod from public.modules where course_id = v_course_id and week_number = 13;

  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod, 'Professions and Studies: Learn the Basics (Part 1 of 2)',
      'Learn professions without an article after "sein", and the distinction between "studieren" and "lernen".',
      array['vocabulary','grammar'], 1, 'published', 15)
    returning id into v_lesson;

  insert into public.vocabulary (language_id, german_word, article, plural_form, english_meaning, example_sentence_de, example_sentence_en, cefr_level_id, lesson_id)
    values
    (v_lang_id, 'der Lehrer', null, 'die Lehrer', 'teacher (male)', 'Mein Vater ist Lehrer von Beruf.', 'My father is a teacher by profession.', v_a1_id, v_lesson),
    (v_lang_id, 'die Lehrerin', null, 'die Lehrerinnen', 'teacher (female)', 'Meine Mutter ist Lehrerin.', 'My mother is a teacher.', v_a1_id, v_lesson),
    (v_lang_id, 'der Ingenieur', null, 'die Ingenieure', 'engineer (male)', 'Er arbeitet als Ingenieur.', 'He works as an engineer.', v_a1_id, v_lesson),
    (v_lang_id, 'die Krankenschwester', null, 'die Krankenschwestern', 'nurse (female)', 'Sie ist Krankenschwester von Beruf.', 'She is a nurse by profession.', v_a1_id, v_lesson),
    (v_lang_id, 'der Student', null, 'die Studenten', 'student (male)', 'Ich bin Student an der Universität.', 'I am a student at the university.', v_a1_id, v_lesson),
    (v_lang_id, 'die Schule', null, 'die Schulen', 'school', 'Meine Tochter geht noch zur Schule.', 'My daughter still goes to school.', v_a1_id, v_lesson),
    (v_lang_id, 'die Universität', null, 'die Universitäten', 'university', 'Ich studiere an der Universität.', 'I study at the university.', v_a1_id, v_lesson),
    (v_lang_id, 'studieren', null, null, 'to study (at university)', 'Ich studiere Informatik.', 'I am studying computer science.', v_a1_id, v_lesson),
    (v_lang_id, 'lernen', null, null, 'to learn / study (a subject or skill)', 'Ich lerne Deutsch.', 'I am learning German.', v_a1_id, v_lesson),
    (v_lang_id, 'der Beruf', null, 'die Berufe', 'profession', 'Was bist du von Beruf?', 'What is your profession?', v_a1_id, v_lesson),
    (v_lang_id, 'arbeiten als', null, null, 'to work as', 'Ich arbeite als Verkäufer.', 'I work as a salesperson.', v_a1_id, v_lesson);

  insert into public.exercises (lesson_id, skill, type, stage, prompt, prompt_en, content, correct_answer, explanation, points, sort_order, status)
  values
  (v_lesson, 'grammar', 'explanation', 'teach', 'Grammar focus: professions without an article, and "studieren" vs. "lernen"', null,
    jsonb_build_object(
      'body', 'Unlike English, German drops the article before a profession after "sein": "Ich bin Lehrer" (not "Ich bin ein Lehrer"), unless the profession is further described ("Ich bin ein guter Lehrer"). Many professions add "-in" for a female form: der Lehrer -> die Lehrerin, der Student -> die Studentin. "Von Beruf" (by profession) is a common way to ask or state a job: "Was bist du von Beruf?" "studieren" means to study at a university (an academic pursuit as a whole), while "lernen" means to learn or study a specific subject/skill at any level: "Ich studiere Informatik" vs. "Ich lerne Deutsch."',
      'examples', jsonb_build_array(
        jsonb_build_object('de', 'Ich bin Lehrerin von Beruf.', 'en', 'I am a teacher by profession. (no article before the profession)'),
        jsonb_build_object('de', 'Ich studiere Informatik an der Universität.', 'en', 'I am studying computer science at the university.'),
        jsonb_build_object('de', 'Ich lerne Deutsch, aber ich studiere Medizin.', 'en', 'I am learning German, but I am studying medicine. (different verbs for different kinds of "studying")')
      )
    ), null, null, 0, 1, 'published'),

  (v_lesson, 'reading', 'explanation', 'demonstrate', 'Worked example: talking about professions and studies', null,
    jsonb_build_object(
      'worked_example', E'A: Was bist du von Beruf?\nB: Ich bin Krankenschwester von Beruf. Und du?\nA: Ich studiere noch. Ich studiere Informatik an der Universität.\nB: Das ist interessant! Was möchtest du später werden?\nA: Ich möchte Softwareentwickler werden.',
      'notes', jsonb_build_array(
        '"Ich bin Krankenschwester" has no article before the profession, following the rule above.',
        '"Ich studiere noch" (I am still studying) signals A is a student, not yet working.',
        '"werden" (to become) + a profession, with no article, states a future goal: "Ich möchte Softwareentwickler werden."'
      )
    ), null, null, 0, 2, 'published'),

  (v_lesson, 'vocabulary', 'flashcard_set', 'teach', 'Review professions and education vocabulary', null,
    jsonb_build_object('vocabulary_ids', (select jsonb_agg(id) from public.vocabulary where lesson_id = v_lesson)), null, null, 5, 3, 'published'),

  (v_lesson, 'grammar', 'multiple_choice', 'guided_practice', 'Wie fragt man nach dem Beruf?', 'How do you ask about someone''s profession?',
    jsonb_build_object('question', 'Wie fragt man nach dem Beruf?', 'options', jsonb_build_array('Was bist du von Beruf?', 'Wie alt bist du?', 'Wo wohnst du?', 'Was isst du gern?')),
    jsonb_build_object('index', 0), null, 10, 4, 'published'),

  (v_lesson, 'grammar', 'fill_blank', 'guided_practice', 'Komplettiere: Ich bin Lehrerin ___ Beruf.', 'Complete the sentence: Ich bin Lehrerin ___ Beruf. (by profession)',
    jsonb_build_object('sentence', 'Ich bin Lehrerin ___ Beruf.', 'hint', 'von'),
    jsonb_build_object('accepted', jsonb_build_array('von')), null, 10, 5, 'published'),

  (v_lesson, 'grammar', 'sentence_order', 'guided_practice', 'Bring die Wörter in die richtige Reihenfolge.', 'Put the words in the correct order.',
    jsonb_build_object('words', jsonb_build_array('Ich', 'studiere', 'Informatik', 'an', 'der', 'Universität.')),
    jsonb_build_object('sentence', 'Ich studiere Informatik an der Universität.'), null, 10, 6, 'published');

  insert into public.curriculum_resources (lesson_id, title, url, provider, description, resource_type) values
  (v_lesson, 'Nicos Weg A1 - Berufe', 'https://learngerman.dw.com/de/nicos-weg/c-36519697', 'DW Nicos Weg', 'Free beginner episodes on professions and studies.', 'video'),
  (v_lesson, 'Goethe-Institut A1 start German course overview', 'https://www.goethe.de/en/spr/kur/stu.html', 'Goethe-Institut', 'Official course and exam information for A1.', 'external_link');

  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod, 'Professions and Studies: Put It Into Practice (Part 2 of 2)',
      'Talk about professions and studies using "von Beruf", "arbeiten als", and the distinction between "studieren" and "lernen".',
      array['reading','listening','writing','speaking'], 2, 'published', 22)
    returning id into v_lesson;

  insert into public.exercises (lesson_id, skill, type, stage, prompt, prompt_en, content, correct_answer, explanation, points, sort_order, status)
  values
  (v_lesson, 'reading', 'reading_comprehension', 'independent_practice', 'Lies den Dialog und beantworte die Fragen.', 'Read the dialogue and answer the questions.',
    jsonb_build_object(
      'passage', E'A: Was bist du von Beruf?\nB: Ich bin Krankenschwester von Beruf. Und du?\nA: Ich studiere noch. Ich studiere Informatik an der Universität.\nB: Das ist interessant! Was möchtest du später werden?\nA: Ich möchte Softwareentwickler werden.',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Was ist der Beruf von Person B?', 'options', jsonb_build_array('Lehrerin', 'Krankenschwester', 'Studentin'), 'answerIndex', 1),
        jsonb_build_object('q', 'Was möchte Person A werden?', 'options', jsonb_build_array('Lehrer', 'Arzt', 'Softwareentwickler'), 'answerIndex', 2)
      )
    ), null, null, 15, 7, 'published'),

  (v_lesson, 'listening', 'listening_comprehension', 'independent_practice', 'Hör zu und beantworte die Fragen.', 'Listen and answer the questions.',
    jsonb_build_object(
      'transcript', 'Ich heiße Sofia. Ich bin Ingenieurin von Beruf und arbeite bei einer großen Firma. Mein Bruder studiert noch Medizin an der Universität.',
      'ttsLang', 'de-DE',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Was ist Sofias Beruf?', 'options', jsonb_build_array('Lehrerin', 'Ingenieurin', 'Studentin'), 'answerIndex', 1),
        jsonb_build_object('q', 'Was macht Sofias Bruder?', 'options', jsonb_build_array('Er arbeitet.', 'Er studiert Medizin.', 'Er lernt Deutsch.'), 'answerIndex', 1)
      )
    ), null, null, 10, 8, 'published'),

  (v_lesson, 'speaking', 'speaking_prompt', 'guided_practice', 'Partneraufgabe: Wer ist das? (Informationslücke)', 'Partner task: who is that? (information gap)',
    jsonb_build_object(
      'instructions', E'A genuine information-gap task for two partners: you each know two of four people well, and have nothing but a question mark for the other two. Choose your role below -- the app shows only your own card. Take turns asking in German what the other person knows ("Was ist [Name] von Beruf?", "Was studiert/lernt [Name]?", "Was möchte [Name] werden?") until you both have all four people complete. Then agree on whose profession or goal is the most interesting, and say why.',
      'taskType', 'information_gap',
      'partnerA', jsonb_build_object(
        'label', 'Partner A''s information (fill in Sofia and Jonas by asking Partner B)',
        'schedule', jsonb_build_object('Lena', 'Lehrerin von Beruf, arbeitet an einer Grundschule', 'Sofia', '? (frag Partner B)', 'Markus', 'studiert Medizin an der Universität', 'Jonas', '? (frag Partner B)'),
        'extra', 'Du kennst Lena und Markus gut, aber nicht Sofia und Jonas.'
      ),
      'partnerB', jsonb_build_object(
        'label', 'Partner B''s information (fill in Lena and Markus by asking Partner A)',
        'schedule', jsonb_build_object('Lena', '? (frag Partner A)', 'Sofia', 'Ingenieurin von Beruf, arbeitet bei einer großen Firma', 'Markus', '? (frag Partner A)', 'Jonas', 'lernt noch in der Schule, möchte später Arzt werden'),
        'extra', 'Du kennst Sofia und Jonas gut, aber nicht Lena und Markus.'
      ),
      'sharedGoal', 'Once you both have all four people complete, agree on whose profession or goal is the most interesting, and say why.',
      'modelDialogue', E'A: Was ist Sofia von Beruf?\nB: Sofia ist Ingenieurin von Beruf. Und was macht Markus?\nA: Markus studiert Medizin an der Universität.\nB: Und was möchte Jonas werden?\nA: Das weiß ich nicht -- frag du!\nB: Jonas lernt noch in der Schule. Er möchte später Arzt werden.',
      'modelDialogueEn', E'A: What is Sofia''s profession?\nB: Sofia is an engineer by profession. And what does Markus do?\nA: Markus is studying medicine at the university.\nB: And what does Jonas want to become?\nA: I don''t know -- you ask!\nB: Jonas is still in school. He wants to become a doctor later.',
      'rubric', jsonb_build_array('Asks at least two genuine questions using "von Beruf", "studieren", or "lernen"', 'Correctly fills in the missing people from the partner''s spoken answers, not guesses', 'States an opinion about whose profession or goal is most interesting, with a reason', 'Uses at least one profession or field of study with no article, as taught this week')
    ), null, 'A second genuine two-sided information gap (the first is week 17''s "Der Wochenplan"), broadening partner-task coverage beyond a single isolated example. Each partner opens this lesson on their own device/account and picks their own role, so the UI only renders their own card.', 15, 9, 'published'),

  (v_lesson, 'writing', 'writing_prompt', 'assessment', 'Schreib 4-5 Sätze über deinen Beruf oder dein Studium.', 'Write 4-5 sentences about your profession or studies.',
    jsonb_build_object(
      'instructions', 'Write 4-5 sentences about your profession or studies: what you do/study, where, and what you would like to become or do in the future.',
      'referenceAnswer', 'Ich studiere noch. Ich studiere Betriebswirtschaft an der Universität. Später möchte ich als Managerin arbeiten. Meine Schwester ist schon Ärztin von Beruf.',
      'rubric', jsonb_build_array('Uses "von Beruf" or "arbeiten als" correctly at least once', 'Uses a profession or field of study with no article (following the rule taught)', 'States at least one future goal with "möchte ... werden"', 'At least 4 complete sentences')
    ), null, null, 15, 10, 'published'),

  (v_lesson, 'speaking', 'speaking_prompt', 'assessment', 'Sprich: Erzähl von deinem Beruf oder Studium.', 'Speak: talk about your profession or studies.',
    jsonb_build_object(
      'instructions', 'Speak aloud (or with a partner): say what your profession or field of study is, where, and what you would like to become.',
      'modelDialogue', E'A: Was bist du von Beruf?\nB: Ich bin ... von Beruf. / Ich studiere noch ... .\nA: Was möchtest du später werden?\nB: Ich möchte ... werden.',
      'modelDialogueEn', E'A: What is your profession?\nB: I am a ... by profession. / I am still studying ... .\nA: What would you like to become later?\nB: I would like to become ... .',
      'rubric', jsonb_build_array('Uses "von Beruf" or "studieren"/"lernen" correctly', 'States a profession or field of study with no article', 'States a future goal', 'Natural pronunciation of "ü" and "ch" sounds')
    ), null, 'Self-assessment only: browser speech recognition is not a validated pronunciation grader in this app.', 15, 11, 'published');

  -- =====================================================================
  -- WEEK 14: Employment communication
  -- =====================================================================
  select id into v_mod from public.modules where course_id = v_course_id and week_number = 14;

  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod, 'Job Applications: Learn the Basics (Part 1 of 2)',
      'Learn "seit" + time expressions and the fixed structure of a formal German email.',
      array['vocabulary','grammar'], 1, 'published', 15)
    returning id into v_lesson;

  insert into public.vocabulary (language_id, german_word, article, plural_form, english_meaning, example_sentence_de, example_sentence_en, cefr_level_id, lesson_id)
    values
    (v_lang_id, 'die Stelle', null, 'die Stellen', 'job / position', 'Ich bewerbe mich für die Stelle als Verkäufer.', 'I am applying for the position of salesperson.', v_a1_id, v_lesson),
    (v_lang_id, 'die Bewerbung', null, 'die Bewerbungen', 'application', 'Ich schreibe eine Bewerbung.', 'I am writing an application.', v_a1_id, v_lesson),
    (v_lang_id, 'der Lebenslauf', null, 'die Lebensläufe', 'CV / resume', 'Mein Lebenslauf ist aktuell.', 'My CV is up to date.', v_a1_id, v_lesson),
    (v_lang_id, 'das Vorstellungsgespräch', null, 'die Vorstellungsgespräche', 'job interview', 'Ich freue mich auf ein Vorstellungsgespräch.', 'I am looking forward to an interview.', v_a1_id, v_lesson),
    (v_lang_id, 'die Erfahrung', null, 'die Erfahrungen', 'experience', 'Ich habe viel Erfahrung im Verkauf.', 'I have a lot of experience in sales.', v_a1_id, v_lesson),
    (v_lang_id, 'seit', null, null, 'since / for (a duration)', 'Ich habe seit drei Jahren Erfahrung.', 'I have had experience for three years.', v_a1_id, v_lesson),
    (v_lang_id, 'die Firma', null, 'die Firmen', 'company', 'Ich arbeite bei einer kleinen Firma.', 'I work at a small company.', v_a1_id, v_lesson),
    (v_lang_id, 'sich bewerben', null, null, 'to apply', 'Ich bewerbe mich für die Stelle.', 'I am applying for the position.', v_a1_id, v_lesson),
    (v_lang_id, 'Sehr geehrte/r', null, null, 'Dear (formal letter opening)', 'Sehr geehrte Frau Hoffmann,', 'Dear Mrs. Hoffmann,', v_a1_id, v_lesson),
    (v_lang_id, 'Mit freundlichen Grüßen', null, null, 'Kind regards (formal letter closing)', 'Mit freundlichen Grüßen, Daniyal Khan', 'Kind regards, Daniyal Khan', v_a1_id, v_lesson);

  insert into public.exercises (lesson_id, skill, type, stage, prompt, prompt_en, content, correct_answer, explanation, points, sort_order, status)
  values
  (v_lesson, 'grammar', 'explanation', 'teach', 'Grammar focus: "seit" + time, and formal letter structure', null,
    jsonb_build_object(
      'body', '"seit" (since/for) pairs with the dative case to say how long something has been true: "seit drei Jahren" (for three years), "seit 2020" (since 2020). A formal German email or letter has a fixed structure worth memorizing as whole chunks: it opens with "Sehr geehrte Frau ..." / "Sehr geehrter Herr ..." (or "Sehr geehrte Damen und Herren" if you don''t know the name), and closes with "Mit freundlichen Grüßen" followed by your name -- both far more formal than the "du"-register phrases used in earlier weeks.',
      'examples', jsonb_build_array(
        jsonb_build_object('de', 'Ich habe seit drei Jahren Erfahrung im Verkauf.', 'en', 'I have had experience in sales for three years.'),
        jsonb_build_object('de', 'Sehr geehrte Frau Hoffmann,', 'en', 'Dear Mrs. Hoffmann, (formal opening)'),
        jsonb_build_object('de', 'Mit freundlichen Grüßen', 'en', 'Kind regards (formal closing)')
      )
    ), null, null, 0, 1, 'published'),

  (v_lesson, 'reading', 'explanation', 'demonstrate', 'Worked example: a short application email', null,
    jsonb_build_object(
      'worked_example', E'Sehr geehrte Frau Hoffmann,\nich bewerbe mich für die Stelle als Verkäufer bei Ihrer Firma. Ich habe seit drei Jahren Erfahrung im Verkauf. Ich freue mich auf ein Vorstellungsgespräch.\nMit freundlichen Grüßen,\nDaniyal Khan',
      'notes', jsonb_build_array(
        'The email opens and closes with the fixed formal phrases taught above.',
        '"Ich bewerbe mich für die Stelle als ..." is the standard way to say what job you''re applying for.',
        '"seit drei Jahren" states the duration of experience without needing a full sentence about the past.'
      )
    ), null, null, 0, 2, 'published'),

  (v_lesson, 'vocabulary', 'flashcard_set', 'teach', 'Review job-application vocabulary', null,
    jsonb_build_object('vocabulary_ids', (select jsonb_agg(id) from public.vocabulary where lesson_id = v_lesson)), null, null, 5, 3, 'published'),

  (v_lesson, 'grammar', 'multiple_choice', 'guided_practice', 'Wie schließt man eine formelle E-Mail?', 'How do you close a formal email?',
    jsonb_build_object('question', 'Wie schließt man eine formelle E-Mail?', 'options', jsonb_build_array('Mit freundlichen Grüßen', 'Tschüss', 'Bis später', 'Danke, tschüss')),
    jsonb_build_object('index', 0), null, 10, 4, 'published'),

  (v_lesson, 'grammar', 'fill_blank', 'guided_practice', 'Komplettiere: Ich habe ___ drei Jahren Erfahrung.', 'Complete the sentence: Ich habe ___ drei Jahren Erfahrung. (for three years)',
    jsonb_build_object('sentence', 'Ich habe ___ drei Jahren Erfahrung.', 'hint', 'seit'),
    jsonb_build_object('accepted', jsonb_build_array('seit')), null, 10, 5, 'published'),

  (v_lesson, 'grammar', 'sentence_order', 'guided_practice', 'Bring die Wörter in die richtige Reihenfolge.', 'Put the words in the correct order.',
    jsonb_build_object('words', jsonb_build_array('Ich', 'bewerbe', 'mich', 'für', 'die', 'Stelle.')),
    jsonb_build_object('sentence', 'Ich bewerbe mich für die Stelle.'), null, 10, 6, 'published');

  insert into public.curriculum_resources (lesson_id, title, url, provider, description, resource_type) values
  (v_lesson, 'Nicos Weg A1 - Bewerbung und Arbeit', 'https://learngerman.dw.com/de/nicos-weg/c-36519697', 'DW Nicos Weg', 'Free beginner episodes related to work and applications.', 'video'),
  (v_lesson, 'VHS-Lernportal - Beruf und Bewerbung', 'https://www.vhs-lernportal.de/', 'VHS-Lernportal', 'Free practice unit on job applications and formal communication.', 'external_link');

  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod, 'Job Applications: Put It Into Practice (Part 2 of 2)',
      'Write a short, formal job-application email and talk about work experience using "seit" and formal greetings/closings.',
      array['reading','listening','writing','speaking'], 2, 'published', 20)
    returning id into v_lesson;

  insert into public.exercises (lesson_id, skill, type, stage, prompt, prompt_en, content, correct_answer, explanation, points, sort_order, status)
  values
  (v_lesson, 'reading', 'reading_comprehension', 'independent_practice', 'Lies die E-Mail und beantworte die Fragen.', 'Read the email and answer the questions.',
    jsonb_build_object(
      'passage', E'Sehr geehrte Frau Hoffmann,\nich bewerbe mich für die Stelle als Verkäufer bei Ihrer Firma. Ich habe seit drei Jahren Erfahrung im Verkauf. Ich freue mich auf ein Vorstellungsgespräch.\nMit freundlichen Grüßen,\nDaniyal Khan',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Für welche Stelle bewirbt sich Daniyal?', 'options', jsonb_build_array('Lehrer', 'Verkäufer', 'Ingenieur'), 'answerIndex', 1),
        jsonb_build_object('q', 'Wie viele Jahre Erfahrung hat er?', 'options', jsonb_build_array('zwei Jahre', 'drei Jahre', 'fünf Jahre'), 'answerIndex', 1)
      )
    ), null, null, 15, 7, 'published'),

  (v_lesson, 'listening', 'listening_comprehension', 'independent_practice', 'Hör zu und beantworte die Fragen.', 'Listen and answer the questions.',
    jsonb_build_object(
      'transcript', 'Guten Tag, ich heiße Amina. Ich habe seit zwei Jahren Erfahrung als Krankenschwester und möchte mich für eine Stelle in Ihrer Firma bewerben.',
      'ttsLang', 'de-DE',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Wie viele Jahre Erfahrung hat Amina?', 'options', jsonb_build_array('ein Jahr', 'zwei Jahre', 'drei Jahre'), 'answerIndex', 1),
        jsonb_build_object('q', 'Als was hat Amina Erfahrung?', 'options', jsonb_build_array('Lehrerin', 'Krankenschwester', 'Ingenieurin'), 'answerIndex', 1)
      )
    ), null, null, 10, 8, 'published'),

  (v_lesson, 'writing', 'writing_prompt', 'assessment', 'Schreib eine kurze Bewerbungs-E-Mail (4-5 Sätze).', 'Write a short application email (4-5 sentences).',
    jsonb_build_object(
      'instructions', 'Write a short, formal email (4-5 sentences) applying for a job: use a formal opening and closing, say which job, and mention your experience with "seit".',
      'referenceAnswer', 'Sehr geehrte Damen und Herren, ich bewerbe mich für die Stelle als Lehrerin. Ich habe seit vier Jahren Erfahrung im Unterrichten. Ich freue mich auf ein Vorstellungsgespräch. Mit freundlichen Grüßen, Lena Fischer.',
      'rubric', jsonb_build_array('Uses a formal opening ("Sehr geehrte/r ...")', 'Uses a formal closing ("Mit freundlichen Grüßen")', 'Uses "seit" + a time expression correctly', 'At least 4 complete sentences')
    ), null, null, 15, 9, 'published'),

  (v_lesson, 'speaking', 'speaking_prompt', 'assessment', 'Rollenspiel: Ein kurzes Vorstellungsgespräch.', 'Roleplay: a short job interview.',
    jsonb_build_object(
      'instructions', 'With a partner (or alone, speaking aloud), roleplay a short job interview: the interviewer asks about experience, and the applicant answers using "seit".',
      'modelDialogue', E'A: Warum möchten Sie hier arbeiten?\nB: Ich habe seit ... Jahren Erfahrung als ... und ich bewerbe mich gern für diese Stelle.\nA: Vielen Dank für das Gespräch.',
      'modelDialogueEn', E'A: Why would you like to work here?\nB: I have had ... years of experience as a/an ... and I am happy to apply for this position.\nA: Thank you for the interview.',
      'rubric', jsonb_build_array('Uses "seit" + a time expression correctly', 'States a profession or field of experience', 'Maintains a formal "Sie" register throughout', 'Natural pronunciation of "ü" and "ch" sounds')
    ), null, 'Self-assessment only: browser speech recognition is not a validated pronunciation grader in this app.', 15, 10, 'published');

  -- =====================================================================
  -- WEEK 15: Past experiences
  -- =====================================================================
  select id into v_mod from public.modules where course_id = v_course_id and week_number = 15;

  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod, 'The Perfekt Tense: Learn the Basics (Part 1 of 2)',
      'Learn to form the Perfekt tense ("haben"/"sein" + Partizip II) -- the first past-tense grammar in this course.',
      array['vocabulary','grammar'], 1, 'published', 18)
    returning id into v_lesson;

  insert into public.vocabulary (language_id, german_word, article, plural_form, english_meaning, example_sentence_de, example_sentence_en, cefr_level_id, lesson_id)
    values
    (v_lang_id, 'gemacht', null, null, 'made / done (Partizip II of "machen")', 'Was hast du gemacht?', 'What did you do?', v_a1_id, v_lesson),
    (v_lang_id, 'gewesen', null, null, 'been (Partizip II of "sein")', 'Ich bin im Kino gewesen.', 'I have been to the cinema.', v_a1_id, v_lesson),
    (v_lang_id, 'gegangen', null, null, 'gone / went (Partizip II of "gehen")', 'Ich bin ins Kino gegangen.', 'I went to the cinema.', v_a1_id, v_lesson),
    (v_lang_id, 'gegessen', null, null, 'eaten (Partizip II of "essen")', 'Wir haben etwas gegessen.', 'We ate something.', v_a1_id, v_lesson),
    (v_lang_id, 'getrunken', null, null, 'drunk (Partizip II of "trinken")', 'Ich habe Kaffee getrunken.', 'I drank coffee.', v_a1_id, v_lesson),
    (v_lang_id, 'gekauft', null, null, 'bought (Partizip II of "kaufen")', 'Ich habe ein Buch gekauft.', 'I bought a book.', v_a1_id, v_lesson),
    (v_lang_id, 'gelernt', null, null, 'learned (Partizip II of "lernen")', 'Ich habe Deutsch gelernt.', 'I learned German.', v_a1_id, v_lesson),
    (v_lang_id, 'gesehen', null, null, 'seen (Partizip II of "sehen")', 'Ich habe einen Film gesehen.', 'I saw a film.', v_a1_id, v_lesson),
    (v_lang_id, 'gestern', null, null, 'yesterday', 'Gestern bin ich ins Kino gegangen.', 'Yesterday I went to the cinema.', v_a1_id, v_lesson),
    (v_lang_id, 'letzte Woche', null, null, 'last week', 'Letzte Woche habe ich viel gearbeitet.', 'Last week I worked a lot.', v_a1_id, v_lesson),
    (v_lang_id, 'schon', null, null, 'already', 'Ich habe das Buch schon gelesen.', 'I have already read the book.', v_a1_id, v_lesson);

  insert into public.exercises (lesson_id, skill, type, stage, prompt, prompt_en, content, correct_answer, explanation, points, sort_order, status)
  values
  (v_lesson, 'grammar', 'explanation', 'teach', 'Grammar focus: forming the Perfekt tense', null,
    jsonb_build_object(
      'body', 'The Perfekt tense is German''s everyday way of talking about the past in conversation. It has two parts: a conjugated helper verb ("haben" or "sein") in position two, and a Partizip II (past participle) at the very end of the sentence -- the same verb-to-the-end pattern you''ve already seen with separable verbs and modals. Most verbs use "haben": machen -> gemacht, kaufen -> gekauft, lernen -> gelernt, essen -> gegessen, trinken -> getrunken, sehen -> gesehen. Verbs of motion or change of state use "sein" instead: gehen -> ist gegangen, sein -> ist gewesen. Regular Partizip II forms follow "ge-" + stem + "-t" (gemacht, gekauft, gelernt); the ones above that end in "-en" instead (gegessen, getrunken, gesehen, gegangen, gewesen) are irregular and worth memorizing individually.',
      'examples', jsonb_build_array(
        jsonb_build_object('de', 'Ich habe einen Film gesehen.', 'en', 'I saw a film. ("habe" position two, "gesehen" at the end)'),
        jsonb_build_object('de', 'Ich bin ins Kino gegangen.', 'en', 'I went to the cinema. ("gehen" uses "sein", not "haben")'),
        jsonb_build_object('de', 'Ich habe das Buch schon gelesen.', 'en', '"schon" (already) sits right before the Partizip II')
      )
    ), null, null, 0, 1, 'published'),

  (v_lesson, 'reading', 'explanation', 'demonstrate', 'Worked example: describing yesterday', null,
    jsonb_build_object(
      'worked_example', E'Gestern bin ich ins Kino gegangen. Zuerst habe ich einen Film gesehen. Danach habe ich mit Freunden etwas gegessen. Wir haben viel gelacht. Es war ein schöner Abend.',
      'notes', jsonb_build_array(
        '"bin ... gegangen" uses "sein" because "gehen" is a motion verb; every other Perfekt here uses "haben".',
        '"habe ... gesehen" and "haben ... gegessen" both split around the sentence, helper in position two, Partizip II at the end.',
        '"Zuerst" and "Danach" are the same sequencing connectors from Week 6''s daily routine -- they work just as well for ordering a past story as they do for ordering a daily routine.'
      )
    ), null, null, 0, 2, 'published'),

  (v_lesson, 'vocabulary', 'flashcard_set', 'teach', 'Review Perfekt participles and time words', null,
    jsonb_build_object('vocabulary_ids', (select jsonb_agg(id) from public.vocabulary where lesson_id = v_lesson)), null, null, 5, 3, 'published'),

  (v_lesson, 'grammar', 'multiple_choice', 'guided_practice', 'Welches Hilfsverb passt zu "gehen" im Perfekt?', 'Which helper verb goes with "gehen" in the Perfekt?',
    jsonb_build_object('question', 'Welches Hilfsverb passt zu "gehen" im Perfekt?', 'options', jsonb_build_array('haben', 'sein', 'werden', 'müssen')),
    jsonb_build_object('index', 1), 'Motion verbs like "gehen" use "sein" as the Perfekt helper verb, not "haben".', 10, 4, 'published'),

  (v_lesson, 'grammar', 'fill_blank', 'guided_practice', 'Komplettiere: Ich habe einen Film ___. (sehen)', 'Complete the sentence: Ich habe einen Film ___. (the Partizip II of "sehen")',
    jsonb_build_object('sentence', 'Ich habe einen Film ___.', 'hint', 'sehen, Partizip II'),
    jsonb_build_object('accepted', jsonb_build_array('gesehen')), null, 10, 5, 'published'),

  (v_lesson, 'grammar', 'sentence_order', 'guided_practice', 'Bring die Wörter in die richtige Reihenfolge.', 'Put the words in the correct order.',
    jsonb_build_object('words', jsonb_build_array('Ich', 'bin', 'ins', 'Kino', 'gegangen.')),
    jsonb_build_object('sentence', 'Ich bin ins Kino gegangen.'), 'The helper "bin" ("sein") takes position two, and "gegangen" moves to the end.', 10, 6, 'published');

  insert into public.curriculum_resources (lesson_id, title, url, provider, description, resource_type) values
  (v_lesson, 'Nicos Weg A1 - Perfekt und die Vergangenheit', 'https://learngerman.dw.com/de/nicos-weg/c-36519697', 'DW Nicos Weg', 'Free beginner episodes introducing the Perfekt tense.', 'video'),
  (v_lesson, 'Netzwerk neu (Klett) - Perfekt mit haben und sein', 'https://www.klett-sprachen.de/netzwerk-neu/', 'Netzwerk neu', 'Reference chapter on Perfekt tense formation.', 'external_link');

  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod, 'The Perfekt Tense: Put It Into Practice (Part 2 of 2)',
      'Talk about past experiences using the Perfekt tense ("haben"/"sein" + Partizip II) -- the first past-tense grammar in this course.',
      array['reading','listening','writing','speaking'], 2, 'published', 20)
    returning id into v_lesson;

  insert into public.exercises (lesson_id, skill, type, stage, prompt, prompt_en, content, correct_answer, explanation, points, sort_order, status)
  values
  (v_lesson, 'reading', 'reading_comprehension', 'independent_practice', 'Lies den Text und beantworte die Fragen.', 'Read the text and answer the questions.',
    jsonb_build_object(
      'passage', E'Gestern bin ich ins Kino gegangen. Zuerst habe ich einen Film gesehen. Danach habe ich mit Freunden etwas gegessen. Wir haben viel gelacht. Es war ein schöner Abend.',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Wohin ist die Person gestern gegangen?', 'options', jsonb_build_array('ins Kino', 'in die Schule', 'zur Arbeit'), 'answerIndex', 0),
        jsonb_build_object('q', 'Was hat die Person danach gemacht?', 'options', jsonb_build_array('geschlafen', 'mit Freunden gegessen', 'ein Buch gelesen'), 'answerIndex', 1)
      )
    ), null, null, 15, 7, 'published'),

  (v_lesson, 'listening', 'listening_comprehension', 'independent_practice', 'Hör zu und beantworte die Fragen.', 'Listen and answer the questions.',
    jsonb_build_object(
      'transcript', 'Letzte Woche habe ich viel gearbeitet. Am Samstag bin ich einkaufen gegangen und habe ein neues Buch gekauft. Am Sonntag habe ich das Buch schon gelesen.',
      'ttsLang', 'de-DE',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Was hat die Person am Samstag gekauft?', 'options', jsonb_build_array('ein Buch', 'einen Film', 'eine Tablette'), 'answerIndex', 0),
        jsonb_build_object('q', 'Wann hat die Person das Buch schon gelesen?', 'options', jsonb_build_array('am Samstag', 'am Sonntag', 'letzte Woche'), 'answerIndex', 1)
      )
    ), null, null, 10, 8, 'published'),

  (v_lesson, 'writing', 'writing_prompt', 'assessment', 'Schreib 4-5 Sätze: Was hast du letztes Wochenende gemacht?', 'Write 4-5 sentences: what did you do last weekend?',
    jsonb_build_object(
      'instructions', 'Write 4-5 sentences in the Perfekt tense describing what you did last weekend, using at least one "haben" verb, one "sein" verb, and at least one sequencing connector (zuerst/dann/danach/zuletzt) to link the events.',
      'referenceAnswer', 'Letztes Wochenende bin ich zu meiner Familie gefahren. Zuerst haben wir zusammen gegessen. Danach haben wir viel gelacht. Zuletzt habe ich noch ein bisschen gelernt. Es war ein schönes Wochenende.',
      'rubric', jsonb_build_array('Uses at least one Perfekt form with "haben"', 'Uses at least one Perfekt form with "sein"', 'Uses a time expression (gestern/letzte Woche/am Wochenende)', 'Uses at least one connector word (zuerst/dann/danach/zuletzt)', 'At least 4 complete sentences')
    ), null, null, 15, 9, 'published'),

  (v_lesson, 'speaking', 'speaking_prompt', 'assessment', 'Sprich: Erzähl von einem besonderen Tag.', 'Speak: talk about a special day.',
    jsonb_build_object(
      'instructions', 'Speak aloud (or with a partner): describe a special day or trip from your past, using the Perfekt tense throughout and at least one sequencing connector (zuerst/dann/danach/zuletzt).',
      'modelDialogue', E'A: Was hast du letztes Jahr gemacht?\nB: Ich bin nach ... gefahren. Zuerst habe ich ... gesehen. Danach habe ich ... gegessen.\nA: Das klingt toll!',
      'modelDialogueEn', E'A: What did you do last year?\nB: I went to ... . First I saw ... . Then I ate ... .\nA: That sounds great!',
      'rubric', jsonb_build_array('Uses at least two Perfekt forms correctly (haben and sein)', 'Uses at least one time expression', 'Uses at least one connector word (zuerst/dann/danach/zuletzt)', 'Tells events in a logical order', 'Natural pronunciation of "ch" and "ü" sounds')
    ), null, 'Self-assessment only: browser speech recognition is not a validated pronunciation grader in this app.', 15, 10, 'published');

  -- =====================================================================
  -- WEEK 16: Revision and assessment
  -- =====================================================================
  select id into v_mod from public.modules where course_id = v_course_id and week_number = 16;

  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod, 'Course Review: Learn the Basics (Part 1 of 2)',
      'Review sequencing words (zuerst, dann, danach, zuletzt) and the Perfekt tense needed to build a longer narrative.',
      array['vocabulary','grammar'], 1, 'published', 18)
    returning id into v_lesson;

  insert into public.vocabulary (language_id, german_word, article, plural_form, english_meaning, example_sentence_de, example_sentence_en, cefr_level_id, lesson_id)
    values
    (v_lang_id, 'zuerst', null, null, 'first (of all)', 'Zuerst bin ich aufgestanden.', 'First I got up.', v_a1_id, v_lesson),
    (v_lang_id, 'dann', null, null, 'then', 'Dann habe ich gefrühstückt.', 'Then I had breakfast.', v_a1_id, v_lesson),
    (v_lang_id, 'danach', null, null, 'after that', 'Danach hatte ich einen Termin.', 'After that I had an appointment.', v_a1_id, v_lesson),
    (v_lang_id, 'zuletzt', null, null, 'finally / lastly', 'Zuletzt bin ich nach Hause gegangen.', 'Finally I went home.', v_a1_id, v_lesson),
    (v_lang_id, 'außerdem', null, null, 'besides / also', 'Außerdem habe ich mit meiner Familie telefoniert.', 'I also called my family.', v_a1_id, v_lesson);

  insert into public.exercises (lesson_id, skill, type, stage, prompt, prompt_en, content, correct_answer, explanation, points, sort_order, status)
  values
  (v_lesson, 'grammar', 'explanation', 'teach', 'This week: no new grammar, just connecting everything you know', null,
    jsonb_build_object(
      'body', 'This final week does not introduce new grammar -- it''s a chance to combine everything from Weeks 1-15 into longer, well-organized German. Five connector words make that possible: zuerst (first), dann (then), danach (after that), zuletzt (finally), and außerdem (besides/also). They work like any other sentence-starter you''ve already used: when one of them opens a sentence, the conjugated verb still comes right after it, in position two -- "Zuerst bin ich aufgestanden" (not "Zuerst ich bin aufgestanden").',
      'examples', jsonb_build_array(
        jsonb_build_object('de', 'Zuerst bin ich aufgestanden. Dann habe ich gefrühstückt.', 'en', 'First I got up. Then I had breakfast.'),
        jsonb_build_object('de', 'Danach hatte ich einen Termin beim Arzt.', 'en', 'After that I had an appointment at the doctor''s.'),
        jsonb_build_object('de', 'Zuletzt bin ich nach Hause gegangen.', 'en', 'Finally I went home.')
      )
    ), null, null, 0, 1, 'published'),

  (v_lesson, 'reading', 'explanation', 'demonstrate', 'Worked example: a whole day, using topics from across the course', null,
    jsonb_build_object(
      'worked_example', E'Zuerst bin ich aufgestanden und habe gefrühstückt. Dann bin ich zur Arbeit gefahren -- ich arbeite als Lehrer. Mittags habe ich mit meiner Familie telefoniert. Danach hatte ich einen Termin beim Arzt, weil mein Rücken weh tat. Zuletzt bin ich nach Hause gegangen und habe ein bisschen gelesen.',
      'notes', jsonb_build_array(
        'This single short text reuses Week 6 (aufstehen, frühstücken), Week 13 (arbeite als Lehrer), Week 9 (Familie), Week 11 (einen Termin), Week 12 (der Rücken, weh tat), and Week 15''s Perfekt tense throughout.',
        'Each connector word (zuerst/dann/danach/zuletzt) marks one new step, so the reader always knows what order things happened in.',
        'Mixing a reason clause ("weil mein Rücken weh tat") into a Perfekt narrative is exactly the kind of longer sentence this course has been building toward.'
      )
    ), null, null, 0, 2, 'published'),

  (v_lesson, 'vocabulary', 'flashcard_set', 'teach', 'Review connector words', null,
    jsonb_build_object('vocabulary_ids', (select jsonb_agg(id) from public.vocabulary where lesson_id = v_lesson)), null, null, 5, 3, 'published'),

  (v_lesson, 'grammar', 'multiple_choice', 'guided_practice', 'Welche Reihenfolge ist logisch? "___ bin ich aufgestanden, ___ habe ich gefrühstückt."', 'Which order is logical? "___ I got up, ___ I had breakfast."',
    jsonb_build_object('question', '___ bin ich aufgestanden, ___ habe ich gefrühstückt.', 'options', jsonb_build_array('Zuerst / dann', 'Dann / zuerst', 'Zuletzt / außerdem')),
    jsonb_build_object('index', 0), null, 10, 4, 'published'),

  (v_lesson, 'grammar', 'fill_blank', 'guided_practice', 'Komplettiere: Ich ___ gestern einen Film gesehen. (haben)', 'Complete the sentence: Ich ___ gestern einen Film gesehen. (the Perfekt helper verb)',
    jsonb_build_object('sentence', 'Ich ___ gestern einen Film gesehen.', 'hint', 'haben, ich-form'),
    jsonb_build_object('accepted', jsonb_build_array('habe')), 'Reviewing Week 15: "sehen" takes "haben", not "sein", since it is not a motion verb.', 10, 5, 'published'),

  (v_lesson, 'grammar', 'sentence_order', 'guided_practice', 'Bring die Wörter in die richtige Reihenfolge.', 'Put the words in the correct order.',
    jsonb_build_object('words', jsonb_build_array('Zuerst', 'bin', 'ich', 'aufgestanden.')),
    jsonb_build_object('sentence', 'Zuerst bin ich aufgestanden.'), 'Even after a connector word, the conjugated verb ("bin") stays in position two.', 10, 6, 'published');

  insert into public.curriculum_resources (lesson_id, title, url, provider, description, resource_type) values
  (v_lesson, 'Nicos Weg A1 - vollständiger Kurs (Wiederholung)', 'https://learngerman.dw.com/de/nicos-weg/c-36519697', 'DW Nicos Weg', 'The full A1 course, useful for a last review pass before moving on to A2.', 'video'),
  (v_lesson, 'Goethe-Institut A1 start German course overview', 'https://www.goethe.de/en/spr/kur/stu.html', 'Goethe-Institut', 'Official course and exam information for A1, useful once this review week is complete.', 'external_link');

  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod, 'Course Review: Put It Into Practice (Part 2 of 2)',
      'Review and combine grammar and vocabulary from across the whole course, using sequencing words (zuerst, dann, danach, zuletzt) to build a longer narrative.',
      array['reading','listening','writing','speaking'], 2, 'published', 22)
    returning id into v_lesson;

  insert into public.exercises (lesson_id, skill, type, stage, prompt, prompt_en, content, correct_answer, explanation, points, sort_order, status)
  values
  (v_lesson, 'reading', 'reading_comprehension', 'independent_practice', 'Lies den Text und beantworte die Fragen.', 'Read the text and answer the questions.',
    jsonb_build_object(
      'passage', E'Zuerst bin ich aufgestanden und habe gefrühstückt. Dann bin ich zur Arbeit gefahren -- ich arbeite als Lehrer. Mittags habe ich mit meiner Familie telefoniert. Danach hatte ich einen Termin beim Arzt, weil mein Rücken weh tat. Zuletzt bin ich nach Hause gegangen und habe ein bisschen gelesen.',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Was ist der Beruf der Person?', 'options', jsonb_build_array('Arzt', 'Lehrer', 'Verkäufer'), 'answerIndex', 1),
        jsonb_build_object('q', 'Warum hatte die Person einen Termin beim Arzt?', 'options', jsonb_build_array('Kopfschmerzen', 'der Rücken tat weh', 'Halsschmerzen'), 'answerIndex', 1)
      )
    ), null, null, 15, 7, 'published'),

  (v_lesson, 'listening', 'listening_comprehension', 'independent_practice', 'Hör zu und beantworte die Fragen.', 'Listen and answer the questions.',
    jsonb_build_object(
      'transcript', 'Am Wochenende bin ich zuerst ins Geschäft gegangen und habe ein neues Buch gekauft. Dann habe ich meine Schwester gesehen. Danach haben wir zusammen gegessen. Es war ein schönes Wochenende.',
      'ttsLang', 'de-DE',
      'questions', jsonb_build_array(
        jsonb_build_object('q', 'Was hat die Person zuerst gemacht?', 'options', jsonb_build_array('ein Buch gekauft', 'die Schwester gesehen', 'etwas gegessen'), 'answerIndex', 0),
        jsonb_build_object('q', 'Wen hat die Person dann gesehen?', 'options', jsonb_build_array('den Bruder', 'die Schwester', 'die Mutter'), 'answerIndex', 1)
      )
    ), null, null, 10, 8, 'published'),

  (v_lesson, 'writing', 'writing_prompt', 'assessment', 'Schreib 5-6 Sätze: Erzähl deine letzte Woche.', 'Write 5-6 sentences: tell about your last week.',
    jsonb_build_object(
      'instructions', 'Write 5-6 sentences about your last week, using the Perfekt tense and at least one connector word (zuerst/dann/danach/zuletzt), and mentioning at least two different topics from the course (e.g. family, profession, appointments, directions).',
      'referenceAnswer', 'Zuerst bin ich zur Arbeit gefahren -- ich arbeite als Ingenieurin. Dann habe ich einen Termin beim Arzt gehabt, weil mein Kopf weh tat. Danach habe ich mit meiner Familie telefoniert. Zuletzt bin ich einkaufen gegangen und habe ein neues Buch gekauft. Es war eine gute Woche.',
      'rubric', jsonb_build_array('Uses the Perfekt tense correctly at least twice', 'Uses at least one connector word (zuerst/dann/danach/zuletzt)', 'Mentions at least two different course topics (family/profession/appointments/health/directions/etc.)', 'At least 5 complete sentences')
    ), null, null, 20, 9, 'published'),

  (v_lesson, 'speaking', 'speaking_prompt', 'assessment', 'Sprich 1 Minute: Erzähl von deiner letzten Reise oder einem besonderen Tag.', 'Speak for 1 minute: talk about your last trip or a special day.',
    jsonb_build_object(
      'instructions', 'Speak aloud (or with a partner) for about one minute: tell a longer story about a past trip or special day, using the Perfekt tense and at least two connector words to organize it.',
      'modelDialogue', E'A: Erzähl mir von deiner letzten Reise.\nB: Zuerst bin ich nach ... gefahren. Dann habe ich ... Danach ... Zuletzt ... .\nA: Das klingt nach einer tollen Reise!',
      'modelDialogueEn', E'A: Tell me about your last trip.\nB: First I went to ... . Then I ... After that ... Finally ... .\nA: That sounds like a great trip!',
      'rubric', jsonb_build_array('Uses the Perfekt tense correctly throughout', 'Uses at least two connector words to organize the story', 'Combines at least two different course topics', 'Natural pronunciation of "ch", "ü" and "ß" sounds, reviewed across the whole course')
    ), null, 'Self-assessment only: browser speech recognition is not a validated pronunciation grader in this app.', 20, 10, 'published');

  -- =====================================================================
  -- NEW UNIT (added in the competency-based redesign, not one of the
  -- original 16 weeks): "Free time, hobbies and preferences" --
  -- docs/A1_SYLLABUS.md Section 2, unit 6 -- anchors SI9 ("express and
  -- ask about likes/dislikes"), the one competency Phase D's audit found
  -- zero existing content for (every other competency was at least
  -- retaggable from existing weeks; this one genuinely was not). Stored
  -- as week_number 17 to avoid renumbering/re-keying 11 other weeks'
  -- lookups for a cosmetic ordering preference (`modules.week_number` is
  -- documented, since 00036, as a plain sequence number, not a literal
  -- calendar week) -- this is a known, accepted inconsistency with the
  -- course's "16-Week Plan" title/description, not yet fixed, and is
  -- listed honestly in docs/SECURITY.md rather than silently left implied
  -- as resolved.
  -- =====================================================================
  insert into public.modules (course_id, title, description, week_number, sort_order, status)
    values (v_course_id, 'Free time, hobbies and preferences',
      'A new unit covering free-time activities and expressing likes and dislikes -- competency SI9, not part of the original 16-week plan.',
      17, 17, 'published')
    returning id into v_mod;

  insert into public.lessons (module_id, title, description, skill_focus, sort_order, status, estimated_minutes)
    values (v_mod, 'Hobbies and Preferences: Learn the Basics (Part 1 of 2)',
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
    values (v_mod, 'Hobbies and Preferences: Put It Into Practice (Part 2 of 2)',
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

  -- -------------------------------------------------------------------
  -- An A1 Level Review ("exam" type -- see docs/CURRICULUM.md's assessment
  -- taxonomy) sampling grammar/vocabulary from across the whole 16-week
  -- plan, recommended after completing Week 16's revision lesson.
  -- -------------------------------------------------------------------
  insert into public.assessments (cefr_level_id, title, week_number, status, assessment_type, recommended_after_week)
  values (v_a1_id, 'A1 Level Review: Units 1-16', 16, 'published', 'exam', 16)
  returning id into v_ex;

  insert into public.assessment_questions (assessment_id, skill, prompt, prompt_en, content, correct_answer, max_score, grading_mode, rubric, sort_order)
  values
  (v_ex, 'grammar', 'Wie fragt man nach dem Weg zum Bahnhof?', 'How do you ask for the way to the train station?',
    jsonb_build_object('options', jsonb_build_array('Wie komme ich zum Bahnhof?', 'Wie heißt du?', 'Was kostet das?')), jsonb_build_object('index', 0), 2, 'auto', null, 1),
  (v_ex, 'vocabulary', 'Was bedeutet "der Termin"?', 'What does "der Termin" mean?',
    jsonb_build_object('options', jsonb_build_array('the appointment', 'the ticket', 'the profession')), jsonb_build_object('index', 0), 2, 'auto', null, 2),
  (v_ex, 'grammar', 'Komplettiere: Ich habe ___ Bruder. (ein, accusative)', 'Complete: Ich habe ___ Bruder. (a brother, accusative)',
    jsonb_build_object('sentence', 'Ich habe ___ Bruder.'), jsonb_build_object('accepted', jsonb_build_array('einen')), 3, 'auto', null, 3),
  (v_ex, 'reading', 'Lies: "Ich bin gestern ins Kino gegangen." Welches Tempus wird hier benutzt?', 'Read: "Ich bin gestern ins Kino gegangen." Which tense is used here?',
    jsonb_build_object('options', jsonb_build_array('Präsens', 'Perfekt', 'Futur')), jsonb_build_object('index', 1), 3, 'auto', null, 4),
  (v_ex, 'vocabulary', 'Was bedeutet "der Arzt"?', 'What does "der Arzt" mean?',
    jsonb_build_object('options', jsonb_build_array('the teacher', 'the doctor', 'the engineer')), jsonb_build_object('index', 1), 2, 'auto', null, 5),
  (v_ex, 'writing', 'Schreib 3 Sätze: Was ist dein Beruf und wo wohnst du?', 'Write 3 sentences: what is your profession and where do you live?',
    '{}'::jsonb, null, 10, 'self', 'Uses "von Beruf" or "arbeiten als" for the profession, "es gibt" or a basic description for the home, at least 3 complete sentences.', 6),
  (v_ex, 'speaking', 'Sprich 30 Sekunden: Erzähl, was du letztes Wochenende gemacht hast.', 'Speak for 30 seconds: tell what you did last weekend.',
    '{}'::jsonb, null, 15, 'self', 'Uses the Perfekt tense correctly, uses at least one connector word (zuerst/dann/danach), natural pronunciation.', 7);

  -- -------------------------------------------------------------------
  -- A revision & assessment entry for week 4, as a worked example of the
  -- assessment system (question bank + scoring weights from the PRD).
  -- -------------------------------------------------------------------
  insert into public.assessments (cefr_level_id, title, week_number, status, assessment_type, recommended_after_week)
  values (v_a1_id, 'Units 1-4 Checkpoint: Greetings, Origins, Numbers, Food', 4, 'published', 'checkpoint', 4)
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
  -- Item 4 of the redesign brief's governing continuation message ("the
  -- broader educational content audit... competencies are genuinely
  -- taught, practised, independently assessed and reinforced"). Every
  -- competency already had teach/practice exercises and reinforcement
  -- (flashcards), confirmed by direct query, but only weeks 2, 4 and 16
  -- had a standalone assessment independent of the lesson that taught the
  -- content -- weeks 5-15 and 17 had no checkpoint at all. These three
  -- checkpoints close that gap, each sampling grammar/vocabulary/reading/
  -- writing/speaking from its own week range, following the existing
  -- Units 1-4 checkpoint's format exactly.
  -- -------------------------------------------------------------------
  insert into public.assessments (cefr_level_id, title, week_number, status, assessment_type, recommended_after_week)
  values (v_a1_id, 'Units 5-8 Checkpoint: Shopping, Routines, Directions, Transportation', 8, 'published', 'checkpoint', 8)
  returning id into v_ex;

  insert into public.assessment_questions (assessment_id, skill, prompt, prompt_en, content, correct_answer, max_score, grading_mode, rubric, sort_order)
  values
  (v_ex, 'grammar', 'Wie fragt man nach dem Preis?', 'How do you ask about the price?',
    jsonb_build_object('options', jsonb_build_array('Was kostet das?', 'Wie heißt das?', 'Wo ist das?')), jsonb_build_object('index', 0), 2, 'auto', null, 1),
  (v_ex, 'vocabulary', 'Was bedeutet "aufstehen"?', 'What does "aufstehen" mean?',
    jsonb_build_object('options', jsonb_build_array('to go to sleep', 'to get up', 'to work')), jsonb_build_object('index', 1), 2, 'auto', null, 2),
  (v_ex, 'grammar', 'Komplettiere: Biegen Sie rechts ___. (separable verb "abbiegen")', 'Complete: Biegen Sie rechts ___. (the separable verb "to turn")',
    jsonb_build_object('sentence', 'Biegen Sie rechts ___.'), jsonb_build_object('accepted', jsonb_build_array('ab')), 3, 'auto', null, 3),
  (v_ex, 'reading', 'Lies: "Sie müssen an der Haltestelle umsteigen." Was muss die Person tun?', 'Read: "Sie müssen an der Haltestelle umsteigen." What does the person have to do?',
    jsonb_build_object('options', jsonb_build_array('aussteigen und warten', 'die Verbindung wechseln', 'eine neue Fahrkarte kaufen')), jsonb_build_object('index', 1), 3, 'auto', null, 4),
  (v_ex, 'writing', 'Schreib 3 Sätze über deinen Tagesablauf.', 'Write 3 sentences about your daily routine.',
    '{}'::jsonb, null, 10, 'self', 'Uses at least one separable verb (aufstehen/schlafen gehen), states at least one specific time, 3 complete sentences.', 5),
  (v_ex, 'speaking', 'Sprich 30 Sekunden: Frag nach dem Weg zu einem Ort in deiner Stadt.', 'Speak for 30 seconds: ask for directions to a place in your city.',
    '{}'::jsonb, null, 15, 'self', 'Correctly uses "Wie komme ich zum/zur ...?", includes at least one direction word (links/rechts/geradeaus).', 6);

  insert into public.assessments (cefr_level_id, title, week_number, status, assessment_type, recommended_after_week)
  values (v_a1_id, 'Units 9-12 Checkpoint: Family, Housing, Appointments, Health', 12, 'published', 'checkpoint', 12)
  returning id into v_ex;

  insert into public.assessment_questions (assessment_id, skill, prompt, prompt_en, content, correct_answer, max_score, grading_mode, rubric, sort_order)
  values
  (v_ex, 'grammar', 'Komplettiere: Ich habe ___ Schwester. (eine, accusative)', 'Complete: Ich habe ___ Schwester. (a sister, accusative)',
    jsonb_build_object('sentence', 'Ich habe ___ Schwester.'), jsonb_build_object('accepted', jsonb_build_array('eine')), 2, 'auto', null, 1),
  (v_ex, 'vocabulary', 'Was bedeutet "es gibt"?', 'What does "es gibt" mean?',
    jsonb_build_object('options', jsonb_build_array('there is / there are', 'it costs', 'it is called')), jsonb_build_object('index', 0), 2, 'auto', null, 2),
  (v_ex, 'grammar', 'Wie fragt man "Do you have time on Monday?" auf Deutsch?', 'How do you ask "Do you have time on Monday?" in German?',
    jsonb_build_object('options', jsonb_build_array('Haben Sie am Montag Zeit?', 'Sind Sie am Montag frei?', 'Kommen Sie am Montag?')), jsonb_build_object('index', 0), 2, 'auto', null, 3),
  (v_ex, 'reading', 'Lies: "Mein Kopf tut weh." Was ist das Problem der Person?', 'Read: "Mein Kopf tut weh." What is the person''s problem?',
    jsonb_build_object('options', jsonb_build_array('Bauchschmerzen', 'Kopfschmerzen', 'Halsschmerzen')), jsonb_build_object('index', 1), 3, 'auto', null, 4),
  (v_ex, 'writing', 'Schreib 3 Sätze über deine Familie oder deine Wohnung.', 'Write 3 sentences about your family or your home.',
    '{}'::jsonb, null, 10, 'self', 'Uses a possessive article correctly (mein/meine) or "es gibt", 3 complete sentences.', 5),
  (v_ex, 'speaking', 'Sprich 30 Sekunden: Vereinbare einen Termin am Telefon.', 'Speak for 30 seconds: make an appointment over the phone.',
    '{}'::jsonb, null, 15, 'self', 'Uses "können" to ask about availability, proposes a specific day/time.', 6);

  insert into public.assessments (cefr_level_id, title, week_number, status, assessment_type, recommended_after_week)
  values (v_a1_id, 'Units 13-15 Checkpoint: Professions, Job Applications, Past Experiences', 15, 'published', 'checkpoint', 15)
  returning id into v_ex;

  insert into public.assessment_questions (assessment_id, skill, prompt, prompt_en, content, correct_answer, max_score, grading_mode, rubric, sort_order)
  values
  (v_ex, 'grammar', 'Wie sagt man "I am a teacher by profession" auf Deutsch?', 'How do you say "I am a teacher by profession" in German?',
    jsonb_build_object('options', jsonb_build_array('Ich bin Lehrerin von Beruf.', 'Ich bin eine Lehrerin von Beruf.', 'Ich arbeite Lehrerin.')), jsonb_build_object('index', 0), 2, 'auto', null, 1),
  (v_ex, 'vocabulary', 'Was bedeutet "Mit freundlichen Grüßen"?', 'What does "Mit freundlichen Grüßen" mean?',
    jsonb_build_object('options', jsonb_build_array('Kind regards (formal closing)', 'Dear (formal opening)', 'Thank you very much')), jsonb_build_object('index', 0), 2, 'auto', null, 2),
  (v_ex, 'grammar', 'Welches Hilfsverb passt zu "gehen" im Perfekt?', 'Which helper verb goes with "gehen" in the Perfekt?',
    jsonb_build_object('options', jsonb_build_array('haben', 'sein', 'werden')), jsonb_build_object('index', 1), 3, 'auto', null, 3),
  (v_ex, 'reading', 'Lies: "Ich studiere Informatik." Was macht die Person?', 'Read: "Ich studiere Informatik." What is the person doing?',
    jsonb_build_object('options', jsonb_build_array('arbeitet als Informatiker', 'studiert an der Universität', 'lernt Deutsch')), jsonb_build_object('index', 1), 3, 'auto', null, 4),
  (v_ex, 'writing', 'Schreib 3 Sätze im Perfekt: Was hast du letzte Woche gemacht?', 'Write 3 sentences in the Perfekt tense: what did you do last week?',
    '{}'::jsonb, null, 10, 'self', 'Uses at least one Perfekt form with "haben" and one with "sein", 3 complete sentences.', 5),
  (v_ex, 'speaking', 'Sprich 30 Sekunden: Erzähl von deinem Beruf oder Studium.', 'Speak for 30 seconds: talk about your profession or studies.',
    '{}'::jsonb, null, 15, 'self', 'Uses "von Beruf" or "studieren"/"lernen" correctly, states a future goal with "möchte ... werden".', 6);

  -- -------------------------------------------------------------------
  -- A low-stakes "practice" assessment for the week 17 unit, so it has
  -- the same kind of standalone check every other week range now has,
  -- without inflating it to "checkpoint" weight for a single week.
  -- -------------------------------------------------------------------
  insert into public.assessments (cefr_level_id, title, week_number, status, assessment_type, recommended_after_week)
  values (v_a1_id, 'Practice: Hobbies and Preferences', 17, 'published', 'practice', 17)
  returning id into v_ex2;

  insert into public.assessment_questions (assessment_id, skill, prompt, prompt_en, content, correct_answer, max_score, grading_mode, rubric, sort_order)
  values
  (v_ex2, 'vocabulary', 'Was bedeutet "am liebsten"?', 'What does "am liebsten" mean?',
    jsonb_build_object('options', jsonb_build_array('favorite thing to do', 'never', 'sometimes')), jsonb_build_object('index', 0), 2, 'auto', null, 1),
  (v_ex2, 'grammar', 'Ich spiele ___ Fußball. (to like doing -- with a verb, not "mögen")', 'Complete: I like playing football. (use the adverb form, not "mögen")',
    jsonb_build_object('sentence', 'Ich spiele ___ Fußball.'), jsonb_build_object('accepted', jsonb_build_array('gern', 'gerne')), 2, 'auto', null, 2),
  (v_ex2, 'grammar', 'Was bedeutet "mögen" im Unterschied zu "gern"?', 'What distinguishes "mögen" from "gern"?',
    jsonb_build_object('options', jsonb_build_array('"mögen" + Nomen, "gern" + Verb', '"mögen" + Verb, "gern" + Nomen', 'sie bedeuten dasselbe')), jsonb_build_object('index', 0), 2, 'auto', null, 3),
  (v_ex2, 'speaking', 'Sprich 20 Sekunden: Was ist dein Lieblingshobby und warum?', 'Speak for 20 seconds: what is your favorite hobby and why?',
    '{}'::jsonb, null, 10, 'self', 'Uses "mögen" or "am liebsten"/"Lieblings-" correctly, gives a reason.', 4);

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

  -- =====================================================================
  -- Phase D (docs/EDUCATIONAL_ARCHITECTURE.md Section 10): tag every
  -- evidence-bearing exercise above with the competencies its week
  -- anchors, per docs/A1_SYLLABUS.md Section 2 (adapted to this course's
  -- original week order -- see the mapping comment above v_week_titles).
  -- For weeks 1-16 this is a re-tagging of existing content; week 17
  -- ("Free time, hobbies and preferences") is the net-new unit authored
  -- to close the one gap Phase D's original audit found -- SI9 "express
  -- and ask about likes/dislikes" had no existing week to tag at all.
  -- That gap is now closed: week 17 gives SI9 real, dedicated content
  -- (vocabulary, teach/demonstrate, guided practice, reading/listening
  -- comprehension, a genuine two-role information-gap partner task, and
  -- self-assessed writing/speaking production) rather than a retroactive
  -- tag on unrelated material. Week 1's SI7 ("repair strategies") gap was
  -- closed the same way, with a second lesson under week 1's own module.
  --
  -- A mode-matching exercise type (a listening_comprehension exercise,
  -- for a listening competency) is tagged as that competency's primary
  -- evidence; every other evidence-bearing exercise in the same week
  -- (the guided-practice grammar/vocabulary types) is tagged as
  -- reinforcement, not primary -- per Section 5's scaffolding model,
  -- guided practice supports several competencies at once rather than
  -- being any single one's main proof. `explanation`/`flashcard_set`
  -- exercises are skipped: nothing is graded from them, so there is
  -- nothing to evidence.
  -- =====================================================================
  create temporary table tmp_week_competency (week_number int, code text) on commit drop;
  insert into tmp_week_competency (week_number, code) values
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
    (17, 'SI9'), (17, 'W2'), (17, 'L4'), (17, 'R3');

  create temporary table tmp_mode_primary_type (mode text, primary_type text) on commit drop;
  insert into tmp_mode_primary_type (mode, primary_type) values
    ('listening', 'listening_comprehension'),
    ('reading', 'reading_comprehension'),
    ('writing', 'writing_prompt'),
    ('spoken_interaction', 'speaking_prompt'),
    ('spoken_production', 'speaking_prompt');

  insert into public.exercise_competencies (exercise_id, competency_id, is_primary)
  select distinct e.id, c.id, (e.type = mp.primary_type)
  from tmp_week_competency wc
  join public.modules m on m.course_id = v_course_id and m.week_number = wc.week_number
  join public.lessons l on l.module_id = m.id
  join public.exercises e on e.lesson_id = l.id and e.type not in ('explanation', 'flashcard_set')
  join public.competencies c on c.code = wc.code
  join tmp_mode_primary_type mp on mp.mode = c.mode
  on conflict (exercise_id, competency_id) do nothing;

  -- =====================================================================
  -- Grammar-pattern tagging of exercises (00040_grammar_patterns.sql,
  -- item 3 of the redesign brief's governing continuation message). Each
  -- week's "Grammar focus: ..." explanation exercise names one new
  -- pattern (see the grammar_patterns insert above); its surrounding
  -- multiple_choice/fill_blank/sentence_order exercises are tagged as
  -- that pattern's own primary evidence, same `explanation`-is-skipped
  -- convention as exercise_competencies above (nothing is graded from an
  -- explanation, so there is no evidence to tag). Week 16 introduces no
  -- new pattern (its own explanation says so) and is tagged to GP15
  -- (the Perfekt tense) as genuine spiral reinforcement, not a fresh
  -- pattern invented to fill the week.
  -- =====================================================================
  create temporary table tmp_week_grammar (week_number int, code text) on commit drop;
  insert into tmp_week_grammar (week_number, code) values
    (2, 'GP2'), (3, 'GP3'), (4, 'GP4'), (5, 'GP5'), (6, 'GP6'), (7, 'GP7'),
    (8, 'GP8'), (9, 'GP9'), (10, 'GP10'), (11, 'GP11'), (12, 'GP12'),
    (13, 'GP13'), (14, 'GP14'), (15, 'GP15'), (16, 'GP15'), (17, 'GP16');

  insert into public.exercise_grammar_patterns (exercise_id, grammar_pattern_id, is_primary)
  select distinct e.id, gp.id, true
  from tmp_week_grammar wg
  join public.modules m on m.course_id = v_course_id and m.week_number = wg.week_number
  join public.lessons l on l.module_id = m.id
  join public.exercises e on e.lesson_id = l.id and e.skill = 'grammar' and e.type <> 'explanation'
  join public.grammar_patterns gp on gp.code = wg.code
  on conflict (exercise_id, grammar_pattern_id) do nothing;

  -- Week 1's own skill='grammar' exercises genuinely cover two unrelated
  -- things: GP1 ("heißen" vs. "sein", and greetings) and the repair-
  -- strategy phrases that are SI7's competency, not a grammar pattern at
  -- all ("Wie bitte?", "Können Sie das wiederholen?", spelling things
  -- out) -- tagging the whole week to GP1 the way every other week is
  -- tagged would mislabel three exercises as a grammar rule they do not
  -- teach. Matched by content instead of blanket by week; the three
  -- repair-strategy exercises are deliberately left with no grammar-
  -- pattern tag at all, which is correct, not a gap.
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

end $$;

-- Absolute-beginner "Unit 0" (alphabet/spelling, numbers 0-20, first
-- greetings and repair phrases), defined in
-- supabase/migrations/00045_foundations_unit0.sql as a function rather
-- than inline here, for the same reason apply_curriculum_transition()
-- is: it also has to work by itself against an existing database that
-- never runs this file. The course this function looks up by
-- cefr_level_id already exists at this point (created above), so this
-- is safe to call unconditionally -- the function's own guard makes it
-- a no-op if Unit 0 already exists.
select public.add_foundations_unit0();
select public.apply_a1_pedagogy_updates();
-- Language-accuracy and instructional corrections (00049); must run after the pedagogy update.
select public.apply_a1_quality_corrections();
-- Prompt wording corrections (00050); must run last. Prompt edits keep exercise IDs (exercise_prompt_aliases).
select public.apply_a1_wording_corrections();
