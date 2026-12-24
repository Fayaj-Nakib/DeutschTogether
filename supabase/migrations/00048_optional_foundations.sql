-- A planning preference, not a mastery award. Existing owner-only RLS and
-- authenticated SELECT/INSERT/UPDATE grants on learner_preferences apply.
alter table public.learner_preferences add column if not exists foundations_skipped boolean not null default false;
comment on column public.learner_preferences.foundations_skipped is
  'Learner may omit Unit 0 from future plans after self-diagnostic; never creates mastery or competency evidence.';

alter table public.lessons add column if not exists is_optional boolean not null default false;
comment on column public.lessons.is_optional is 'Published extension available in the learning path but excluded from the default daily sequence.';
