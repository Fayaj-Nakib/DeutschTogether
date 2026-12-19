-- Hosted-beta finding: a confirmed, logged-in user can reach the dashboard
-- without ever completing onboarding (nothing anywhere records "has this
-- person finished onboarding"), and nothing on the Learn page lets them
-- enroll directly either. Fixing the route guard needs an explicit signal
-- to gate on -- today there isn't one, since learner_preferences is
-- auto-created with defaults by handle_new_user() at signup, so "never
-- touched onboarding" and "chose the defaults on purpose" are
-- indistinguishable from its columns alone.
alter table public.learner_preferences
  add column if not exists onboarding_completed_at timestamptz;

-- Backfill: anyone who already has an enrollment row has functionally
-- already been through onboarding -- auto-enrolling in a course is
-- onboarding's only side effect outside learner_preferences itself. This
-- preserves the already-onboarded real learner(s) in production (item 5:
-- preserve existing learner data) rather than forcing them back through
-- the flow the next time the route guard checks this column.
update public.learner_preferences lp
set onboarding_completed_at = now()
where onboarding_completed_at is null
  and exists (select 1 from public.enrollments e where e.user_id = lp.user_id);

-- Hosted-beta finding, clarified directly with the user: explanation
-- language support should be English only, not English+Bangla as
-- originally scoped -- Bangla is dropped. It was previously a selectable
-- value in `preferred_explanation_language` with zero effect anywhere in
-- the app (grepped: never read outside the settings/onboarding forms that
-- set it), so no real learner behavior depends on it existing. Normalize
-- defensively before tightening the constraint, in case it was ever set.
update public.profiles set preferred_explanation_language = 'en' where preferred_explanation_language = 'bn';

alter table public.profiles drop constraint profiles_preferred_explanation_language_check;
alter table public.profiles add constraint profiles_preferred_explanation_language_check
  check (preferred_explanation_language in ('en', 'de'));
