-- German-keyboard audit: a learner typing on a non-German keyboard
-- commonly substitutes "ss" for "ß" and "oe"/"ue"/"ae" for "ö"/"ü"/"ä".
-- The grading in src/lib/grading.js deliberately does NOT apply that
-- substitution as a blanket rule (it would risk treating two genuinely
-- different German words as equivalent); instead, each exercise's own
-- `correct_answer.accepted` list is the place to add a specific alternate
-- spelling, only where it cannot collide with a distinct real word. Of
-- the fill_blank exercises seeded so far, exactly two have an accepted
-- answer containing a special character: week 1's "heiße" and week 4's
-- "möchte". seed.sql adds the same alternates for fresh resets.

update public.exercises e
set correct_answer = jsonb_set(correct_answer, '{accepted}', '["heiße", "heisse"]'::jsonb)
from public.lessons l join public.modules m on m.id = l.module_id
where e.lesson_id = l.id
  and m.week_number = 1
  and e.type = 'fill_blank'
  and e.correct_answer->'accepted' = '["heiße"]'::jsonb;

update public.exercises e
set correct_answer = jsonb_set(correct_answer, '{accepted}', '["möchte", "moechte"]'::jsonb)
from public.lessons l join public.modules m on m.id = l.module_id
where e.lesson_id = l.id
  and m.week_number = 4
  and e.type = 'fill_blank'
  and e.correct_answer->'accepted' = '["möchte"]'::jsonb;
