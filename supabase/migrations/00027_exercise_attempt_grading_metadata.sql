-- Grading/feedback audit: exercise_attempts had no way to tell an
-- automatically-graded objective answer apart from a learner's own
-- subjective self-assessment, a roleplay partner's feedback, or a bare
-- "viewed it" completion marker (teach/demonstrate content, flashcards).
-- Mirrors the `graded_by` column assessment_answers already has
-- (00007_assessments.sql); same four values gradeExercise() now returns
-- as `assessmentMethod` (src/lib/grading.js).

alter table public.exercise_attempts
  add column if not exists graded_by text
  check (graded_by in ('auto', 'self', 'partner', 'completion'));

update public.exercise_attempts ea
set graded_by = case e.type
  when 'writing_prompt' then 'self'
  when 'speaking_prompt' then 'self'
  when 'flashcard_set' then 'completion'
  when 'explanation' then 'completion'
  else 'auto'
end
from public.exercises e
where e.id = ea.exercise_id and ea.graded_by is null;
