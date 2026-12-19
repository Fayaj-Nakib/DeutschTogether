-- Partner roleplay audit: speaking_prompt exercises with a modelDialogue
-- had no English translation, so a complete beginner (or a roleplay
-- partner who doesn't yet read German) had nothing to check their
-- understanding of the dialogue against before performing it. Adds an
-- optional `modelDialogueEn` the UI shows behind a "Show English
-- translation" toggle -- the German dialogue itself stays the primary,
-- default-visible content. Matches each already-seeded roleplay exercise
-- by (week_number, type, presence of modelDialogue): every week has
-- exactly one such exercise. seed.sql carries the same text for fresh
-- resets.

do $$
declare
  v_lesson uuid;
  v_week int;
  v_text text;
  v_pairs text[][] := array[
    array['1', E'A: Good day! My name is ... What is your name?\nB: Good day! My name is ... How are you?\nA: Thanks, good. And you?'],
    array['2', E'A: Where are you from?\nB: I''m from ... And you?\nA: I''m from ... What languages do you speak?\nB: I speak ... and a little German.'],
    array['3', E'A: How old are you?\nB: I am ... years old. And you?\nA: What is your phone number?\nB: My phone number is ...'],
    array['4', E'Waiter: What would you like?\nGuest: I would like ... and ..., please.\nWaiter: Sure. Anything else?\nGuest: No, thanks. The bill, please!'],
    array['5', E'Customer: What does this shirt cost?\nShop assistant: It costs ... euros.\nCustomer: Do you also have it in size ...?\nShop assistant: Yes, here you go.'],
    array['6', E'A: What does your day look like?\nB: I get up at ... o''clock. Then ... . In the evening ... .']
  ];
  v_pair text[];
begin
  foreach v_pair slice 1 in array v_pairs loop
    v_week := v_pair[1]::int;
    v_text := v_pair[2];

    select l.id into v_lesson
    from public.lessons l
    join public.modules m on m.id = l.module_id
    where m.week_number = v_week
    limit 1;

    if v_lesson is not null then
      update public.exercises
      set content = content || jsonb_build_object('modelDialogueEn', v_text)
      where lesson_id = v_lesson
        and type = 'speaking_prompt'
        and content ? 'modelDialogue'
        and not (content ? 'modelDialogueEn');
    end if;
  end loop;
end $$;
