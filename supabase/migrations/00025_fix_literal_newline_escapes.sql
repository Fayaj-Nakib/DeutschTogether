-- Beginner-experience audit finding: several exercises.content JSON values
-- (modelDialogue, referenceAnswer) were authored in supabase/seed.sql using
-- a plain '...' string literal with a literal two-character "\n" inside it
-- instead of an E'...' string. Postgres does not interpret backslash
-- escapes in a plain string literal, so the already-live database stores
-- the literal text "\n" (backslash, n) in those dialogues/model answers
-- instead of an actual line break -- visibly wrong to a learner reading
-- them. seed.sql itself is fixed for fresh resets in the same change that
-- adds this migration; this is the one-time retroactive fix for rows
-- already seeded into the hosted project. Safe to run more than once:
-- once the literal "\n" is gone, `replace()` is a no-op.

update public.exercises
set content = jsonb_set(
  content, '{modelDialogue}',
  to_jsonb(replace(content->>'modelDialogue', '\n', E'\n'))
)
where content ? 'modelDialogue' and strpos(content->>'modelDialogue', '\n') > 0;

update public.exercises
set content = jsonb_set(
  content, '{referenceAnswer}',
  to_jsonb(replace(content->>'referenceAnswer', '\n', E'\n'))
)
where content ? 'referenceAnswer' and strpos(content->>'referenceAnswer', '\n') > 0;
