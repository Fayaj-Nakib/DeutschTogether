-- Adds the actual "teach" and "demonstrate" content 00021 introduced the
-- schema for, to all six published A1 lessons. Original content written
-- for this migration (AGENTS.md rule 6): each "teach" step explains the
-- week's grammar point in English with German examples; each
-- "demonstrate" step walks through a worked example already used
-- elsewhere in that lesson (the reading passage or dialogue), so a
-- learner sees the rule applied correctly before attempting it
-- themselves. German vocabulary, example sentences, and target-language
-- tasks are unchanged -- only the explanatory framing is in English, per
-- the brief.
--
-- Each lesson is located by its week number under the A1 course rather
-- than a stored id, since this migration runs after supabase/seed.sql
-- has already created them. New rows get temporary negative sort_order
-- values (teach lowest, demonstrate next) and every exercise in the
-- lesson is then renumbered 1..N in its final order by a single
-- row_number() pass -- simpler and less error-prone than manually
-- shifting every existing row's sort_order by hand.

do $$
declare
  v_week record;
  v_lesson_id uuid;
  v_teach_prompt text;
  v_teach_body text;
  v_teach_examples jsonb;
  v_demo_prompt text;
  v_demo_worked_example text;
  v_demo_notes jsonb;
begin
  for v_week in select * from (values (1), (2), (3), (4), (5), (6)) as weeks(week_number) loop

    select l.id into v_lesson_id
    from public.lessons l
    join public.modules m on m.id = l.module_id
    join public.courses c on c.id = m.course_id
    join public.cefr_levels cl on cl.id = c.cefr_level_id
    where cl.code = 'A1' and m.week_number = v_week.week_number
    limit 1;

    if v_lesson_id is null then
      continue; -- schema-only environment with no seeded A1 lessons yet
    end if;

    case v_week.week_number
      when 1 then
        v_teach_prompt := 'Grammar focus: "heißen" vs. "sein", and greetings by time of day';
        v_teach_body := 'German has two different verbs where English just uses "to be" for introductions: "heißen" (to be called) gives a name, and "sein" (to be) describes a state, like how someone is doing. Asking for a name uses "Wie heißt du?", never a form of "sein". Greetings also change by time of day: Guten Morgen (morning), Guten Tag (midday/afternoon), Guten Abend (evening). "Hallo" and "Tschüss" work informally at any time.';
        v_teach_examples := jsonb_build_array(
          jsonb_build_object('de', 'Ich heiße Anna.', 'en', 'My name is Anna. ("heißen" gives a name)'),
          jsonb_build_object('de', 'Wie geht es dir?', 'en', 'How are you? (informal -- a "sein"-less set phrase, not "Wie bist du?")'),
          jsonb_build_object('de', 'Guten Morgen! / Guten Tag! / Guten Abend!', 'en', 'Good morning! / Good day! / Good evening! -- greeting changes with the time of day')
        );
        v_demo_prompt := 'Worked example: a real greeting exchange';
        v_demo_worked_example := E'Anna: Hallo! Ich heiße Anna. Wie heißt du?\nBen: Hallo Anna, ich heiße Ben. Wie geht es dir?\nAnna: Mir geht es gut, danke! Und dir?\nBen: Auch gut, danke. Bis später!\nAnna: Tschüss, Ben!';
        v_demo_notes := jsonb_build_array(
          'Anna opens with the informal "Hallo!" then gives her name with "heiße", not a form of "sein".',
          'Ben asks "Wie geht es dir?" -- "dir" marks this as the informal version, used between people on first-name terms.',
          'They close with "Tschüss", the informal goodbye -- "Auf Wiedersehen" would be used in a more formal context instead.'
        );
      when 2 then
        v_teach_prompt := 'Grammar focus: "kommen aus" and "sprechen"';
        v_teach_body := '"kommen" (to come) is a regular verb: ich komme, du kommst, er/sie/es kommt. "sprechen" (to speak) is irregular -- its stem vowel changes from "e" to "i" for "du" and "er/sie/es" only: du sprichst, er/sie/es spricht, but ich spreche, wir sprechen. Saying where you live uses a different verb, "wohnen" ("Ich wohne in..."), which does not change for origin vs. residence -- the two can differ.';
        v_teach_examples := jsonb_build_array(
          jsonb_build_object('de', 'Ich komme aus Bangladesch.', 'en', 'I come from Bangladesh. (regular "kommen")'),
          jsonb_build_object('de', 'Er spricht Deutsch.', 'en', 'He speaks German. (irregular stem change: spricht, not "sprecht")'),
          jsonb_build_object('de', 'Du sprichst gut Englisch.', 'en', 'You speak English well. (same stem change for "du")')
        );
        v_demo_prompt := 'Worked example: introducing where you are from';
        v_demo_worked_example := 'Ich heiße Fayaj. Ich komme aus Bangladesch und ich wohne in Dhaka. Meine Muttersprache ist Bengalisch, aber ich spreche auch Englisch. Jetzt lerne ich Deutsch, weil ich nach Deutschland reisen möchte.';
        v_demo_notes := jsonb_build_array(
          '"kommen aus" names the country of origin; "wohnen in" names where someone lives now -- here they are different places on purpose.',
          '"Muttersprache" (mother tongue) is named directly, then "sprechen" introduces each additional language.',
          '"weil ich nach Deutschland reisen möchte" gives a reason -- "weil" sends the verb to the end of its clause.'
        );
      when 3 then
        v_teach_prompt := 'Grammar focus: asking and giving age, and numbers 0-21';
        v_teach_body := 'German states age with "sein" + number + "Jahre alt" -- not "haben" as English "to have X years" might suggest: "Ich bin zwanzig Jahre alt", never "Ich habe zwanzig Jahre". Numbers 0-9 and 10 are single words to memorize; numbers 21-99 (except the even tens) follow a reversed pattern: ones digit + "und" + tens, e.g. "einundzwanzig" = "ein" + "und" + "zwanzig" (literally "one and twenty").';
        v_teach_examples := jsonb_build_array(
          jsonb_build_object('de', 'Ich bin zwanzig Jahre alt.', 'en', 'I am twenty years old. ("sein", not "haben")'),
          jsonb_build_object('de', 'einundzwanzig', 'en', 'twenty-one -- "ein" + "und" + "zwanzig", the same pattern every compound number from 21-99 follows'),
          jsonb_build_object('de', 'Wie alt bist du?', 'en', 'How old are you?')
        );
        v_demo_prompt := 'Worked example: reading a registration form';
        v_demo_worked_example := E'Anmeldeformular\nName: Fayaj Khan\nAlter: 22 Jahre\nAdresse: Grünstraße 12, Berlin\nTelefonnummer: 0176 1234567';
        v_demo_notes := jsonb_build_array(
          '"Alter: 22 Jahre" gives the age as a bare number + "Jahre" on a form -- in a full sentence this would be "Ich bin zweiundzwanzig Jahre alt".',
          'A "Telefonnummer" is usually read aloud digit by digit in German, the same habit as in English.',
          '"Adresse" gives the street and house number together, with the city named separately.'
        );
      when 4 then
        v_teach_prompt := 'Grammar focus: "möchten" (would like) and ordering politely';
        v_teach_body := '"möchten" (would like) is the polite way to ask for something: ich möchte, du möchtest, er/sie/es möchte. It is far more common when ordering food or shopping than the blunter "wollen" (to want). A polite order almost always pairs "möchte" with "bitte" (please) at the end.';
        v_teach_examples := jsonb_build_array(
          jsonb_build_object('de', 'Ich möchte einen Kaffee, bitte.', 'en', 'I would like a coffee, please.'),
          jsonb_build_object('de', 'Was möchten Sie?', 'en', 'What would you like? (formal "Sie", typically asked by staff)'),
          jsonb_build_object('de', 'Die Rechnung, bitte!', 'en', 'The bill, please!')
        );
        v_demo_prompt := 'Worked example: ordering at a cafe';
        v_demo_worked_example := 'Kellner: Guten Tag! Was möchten Sie? Gast: Ich möchte einen Kaffee und ein Brot mit Käse, bitte. Kellner: Gerne. Noch etwas? Gast: Nein danke. Die Rechnung, bitte!';
        v_demo_notes := jsonb_build_array(
          'The waiter (Kellner) opens with the formal "Was möchten Sie?", using "Sie" for a stranger.',
          'The guest answers with "möchte" + each item + "bitte" -- two items joined with "und".',
          '"Noch etwas?" ("anything else?") is answered with "Nein danke" before asking for the bill.'
        );
      when 5 then
        v_teach_prompt := 'Grammar focus: "kosten", "bezahlen", and asking about price';
        v_teach_body := '"kosten" (to cost) takes the item as its subject: "Das Hemd kostet zwanzig Euro" (literally "The shirt costs twenty euros"). Asking the price uses "Was kostet...?". "bezahlen" (to pay) names the payment method with "mit": "mit Karte" (by card) or "mit Bargeld" (in cash).';
        v_teach_examples := jsonb_build_array(
          jsonb_build_object('de', 'Was kostet das Hemd?', 'en', 'What does the shirt cost?'),
          jsonb_build_object('de', 'Es kostet zwanzig Euro.', 'en', 'It costs twenty euros.'),
          jsonb_build_object('de', 'Ich bezahle mit Karte.', 'en', 'I am paying by card.')
        );
        v_demo_prompt := 'Worked example: buying clothes';
        v_demo_worked_example := 'Verkäufer: Guten Tag! Kann ich Ihnen helfen? Kundin: Ja, ich suche ein Hemd in Größe M. Verkäufer: Hier, bitte. Es kostet zwanzig Euro. Kundin: Gut, ich nehme es. Kann ich mit Karte bezahlen? Verkäufer: Ja, natürlich.';
        v_demo_notes := jsonb_build_array(
          'The customer states what she is looking for with "ich suche" (I am looking for), including the size.',
          'The shop assistant gives the price directly after showing the item: "Es kostet...".',
          'The payment method is only confirmed at the very end, after she agrees to buy it with "ich nehme es".'
        );
      when 6 then
        v_teach_prompt := 'Grammar focus: separable verbs, and telling the time with "um ... Uhr"';
        v_teach_body := 'Separable verbs like "aufstehen" (to get up) split apart in a simple present-tense sentence: the prefix "auf" detaches and moves to the very end -- "Ich stehe um sieben Uhr auf", never "Ich aufstehe". Clock times use "um" + number + "Uhr": "um sieben Uhr" means "at seven o''clock".';
        v_teach_examples := jsonb_build_array(
          jsonb_build_object('de', 'Ich stehe um sieben Uhr auf.', 'en', 'I get up at seven o''clock. ("auf-" moves to the end of the sentence)'),
          jsonb_build_object('de', 'Wie spät ist es?', 'en', 'What time is it?'),
          jsonb_build_object('de', 'morgens / mittags / abends', 'en', 'in the morning / at midday / in the evening')
        );
        v_demo_prompt := 'Worked example: describing a daily routine';
        v_demo_worked_example := E'Mein Tag\nIch stehe um sieben Uhr auf. Morgens frühstücke ich und trinke Kaffee. Ich arbeite von neun bis fünf. Abends koche ich und lese ein bisschen. Ich gehe um elf Uhr schlafen.';
        v_demo_notes := jsonb_build_array(
          'Each sentence pairs a time word ("morgens", "abends") or "um ... Uhr" with one activity.',
          '"stehe ... auf" shows the separable verb split across the sentence, exactly as taught above.',
          'The whole passage follows the real order of a day, morning to night -- a useful shape to copy in your own writing-prompt answer.'
        );
    end case;

    insert into public.exercises (lesson_id, skill, type, stage, prompt, content, correct_answer, explanation, points, sort_order, status)
    values
    (v_lesson_id, 'grammar', 'explanation', 'teach', v_teach_prompt,
      jsonb_build_object('body', v_teach_body, 'examples', v_teach_examples),
      null, null, 0, -2, 'published'),
    (v_lesson_id, 'reading', 'explanation', 'demonstrate', v_demo_prompt,
      jsonb_build_object('worked_example', v_demo_worked_example, 'notes', v_demo_notes),
      null, null, 0, -1, 'published');

    update public.exercises e
    set sort_order = ranked.rn
    from (
      select id, row_number() over (order by sort_order) as rn
      from public.exercises
      where lesson_id = v_lesson_id
    ) ranked
    where ranked.id = e.id;

  end loop;
end $$;
