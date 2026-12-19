-- Beginner-experience audit: exercise prompts (the instructional framing
-- shown above every exercise) were German-only, even for guided-practice
-- and independent-practice exercises aimed at complete beginners who have
-- not yet learned enough German to parse an instruction written in it.
-- `prompt_en` is an English instructional paraphrase shown instead of (with
-- the German `prompt` kept visible underneath, smaller) when the learner's
-- `preferred_explanation_language` is not 'de'. It translates the
-- *instruction*, never the target-language content being tested: answer
-- options, comprehension passages/questions and vocabulary stay German,
-- so this never trivializes or reveals an answer -- see docs/CURRICULUM.md.
--
-- `explanation`/`flashcard_set` (teach-stage) exercises are untouched:
-- their `prompt` ("Grammar focus: ...") is already written in English.
--
-- This matches each already-seeded row by (week_number, sort_order), the
-- same approach 00022/00023 used, since this content has no other natural
-- key. seed.sql is updated in the same change for fresh resets.

alter table public.exercises add column if not exists prompt_en text;

do $$
declare
  v_lesson uuid;
  v_week int;
  v_sort int;
  v_text text;
  v_pairs text[][] := array[
    -- week, sort_order, English prompt
    array['1', '4', 'How do you say "Hello" (informal) in German?'],
    array['1', '5', 'Complete the sentence: Ich ___ Anna. (the verb that gives a name)'],
    array['1', '6', 'Complete the sentence: Wie ___ dein Name? (the verb "to be")'],
    array['1', '7', 'Put the words in the correct order.'],
    array['1', '8', 'Read the dialogue and answer the questions.'],
    array['1', '9', 'Listen to the text (text-to-speech) and answer the questions.'],
    array['1', '10', 'Write 3-4 sentences: introduce yourself.'],
    array['1', '11', 'Roleplay: greet a partner and introduce yourself.'],

    array['2', '4', 'Complete the sentence: Ich ___ aus Bangladesch. (the verb "to come")'],
    array['2', '5', 'Which verb fits? Er ___ Deutsch und Englisch.'],
    array['2', '6', 'Put the words in the correct order.'],
    array['2', '7', 'Read the text and answer the questions.'],
    array['2', '8', 'Listen and answer the questions.'],
    array['2', '9', 'Write 3-4 sentences about yourself: country, language, where you live.'],
    array['2', '10', 'Speak: answer "Woher kommst du?" (Where are you from?) and "Welche Sprachen sprichst du?" (What languages do you speak?)'],

    array['3', '4', 'How do you ask about someone''s age?'],
    array['3', '5', 'Complete the sentence: Ich ___ zwanzig Jahre alt. (the verb "to be")'],
    array['3', '6', 'Put the words in the correct order.'],
    array['3', '7', 'Read the form and answer the questions.'],
    array['3', '8', 'Listen and note the numbers.'],
    array['3', '9', 'Write a short personal profile about yourself.'],
    array['3', '10', 'Speak: ask and answer questions about age, address, and phone number.'],

    array['4', '4', 'Complete the sentence: Ich ___ einen Kaffee. (the verb "would like")'],
    array['4', '5', 'Which article fits? ___ Rechnung (the bill)'],
    array['4', '6', 'Put the words in the correct order.'],
    array['4', '7', 'Read the menu and answer the questions.'],
    array['4', '8', 'Listen to the cafe dialogue and answer the questions.'],
    array['4', '9', 'Write a cafe order.'],
    array['4', '10', 'Roleplay: order at a cafe.'],
    array['4', '11', 'Independent speaking practice: describe your favourite food.'],

    array['5', '4', 'How do you ask about the price?'],
    array['5', '5', 'Complete the sentence: Ich ___ mit Karte. (the verb "to pay")'],
    array['5', '6', 'Put the words in the correct order.'],
    array['5', '7', 'Read the price tag and answer the questions.'],
    array['5', '8', 'Listen to the shop dialogue and answer the questions.'],
    array['5', '9', 'Write a short shopping dialogue.'],
    array['5', '10', 'Roleplay: buy clothing in a shop.'],
    array['5', '11', 'Independent speaking practice: describe a purchase.'],

    array['6', '4', 'How do you ask for the time?'],
    array['6', '5', 'Complete the sentence: Ich stehe um sieben Uhr ___. (the separable verb "to get up")'],
    array['6', '6', 'Put the words in the correct order.'],
    array['6', '7', 'Read the daily routine and answer the questions.'],
    array['6', '8', 'Listen and answer the questions about the daily routine.'],
    array['6', '9', 'Write 4-5 sentences about your daily routine.'],
    array['6', '10', 'Speak: describe your typical day.']
  ];
  v_pair text[];
begin
  foreach v_pair slice 1 in array v_pairs loop
    v_week := v_pair[1]::int;
    v_sort := v_pair[2]::int;
    v_text := v_pair[3];

    select l.id into v_lesson
    from public.lessons l
    join public.modules m on m.id = l.module_id
    where m.week_number = v_week
    limit 1;

    if v_lesson is not null then
      update public.exercises
      set prompt_en = v_text
      where lesson_id = v_lesson and sort_order = v_sort and prompt_en is null;
    end if;
  end loop;
end $$;
