-- Hosted-beta finding: a lesson was a flat list of graded exercises with
-- no distinct step that taught a rule or demonstrated it worked before a
-- learner had to apply it. Post-answer `explanation` text existed, but
-- only ever appeared *after* a graded attempt -- nothing introduced new
-- grammar or vocabulary beforehand. Adds a `stage` taxonomy
-- (teach -> demonstrate -> guided_practice -> independent_practice ->
-- assessment) and a new, non-gradable `explanation` exercise type to hold
-- real teach/demonstrate content; 00023 adds that content for all six
-- published weeks.

alter table public.exercises drop constraint exercises_type_check;
alter table public.exercises add constraint exercises_type_check
  check (type in (
    'explanation', 'multiple_choice', 'fill_blank', 'sentence_order', 'matching',
    'listening_comprehension', 'reading_comprehension', 'writing_prompt',
    'speaking_prompt', 'flashcard_set'
  ));

alter table public.exercises
  add column if not exists stage text not null default 'independent_practice'
  check (stage in ('teach', 'demonstrate', 'guided_practice', 'independent_practice', 'assessment'));

-- Backfill every existing exercise's stage from its type. This is a pure
-- function of `type` alone, so one table-wide statement covers every
-- lesson, not a per-lesson one: reviewing vocabulary is teaching; the
-- three "check one answer, with a hint available" types are guided
-- practice; the two comprehension types ask a learner to work from a
-- passage/audio with no further scaffolding, i.e. independently; and the
-- two self-assessed production types are already positioned last in
-- every existing lesson, functioning as that lesson's own concluding
-- check -- exactly what the "assessment" stage of a lesson means here
-- (distinct from the separate, cross-lesson public.assessments table).
update public.exercises set stage = case type
  when 'flashcard_set' then 'teach'
  when 'multiple_choice' then 'guided_practice'
  when 'fill_blank' then 'guided_practice'
  when 'sentence_order' then 'guided_practice'
  when 'matching' then 'guided_practice'
  when 'reading_comprehension' then 'independent_practice'
  when 'listening_comprehension' then 'independent_practice'
  when 'writing_prompt' then 'assessment'
  when 'speaking_prompt' then 'assessment'
  else stage
end;
