-- Found during the beta-readiness audit via a real E2E run, not just code
-- review: startOrResumeAttempt() in src/lib/queries/assessments.js does a
-- check-then-insert ("is there an in_progress attempt? no -> insert one")
-- with no unique constraint behind it. Two near-simultaneous calls (React
-- Strict Mode's double-effect in dev reproduced this reliably, but a
-- double-click or two open tabs would too) both see "no existing attempt"
-- and both insert, leaving one real graded attempt and one orphaned,
-- never-graded phantom row with null scores. Confirmed against a live
-- local database with two duplicate rows per user before this fix.
--
-- Worse than just confusing: a later page load's
-- `.eq('status','in_progress').maybeSingle()` outright errors once two
-- in_progress rows exist for the same assessment+user (PostgREST rejects
-- a single()/maybeSingle() that matches more than one row), breaking the
-- assessment page until the duplicate is manually cleaned up.
--
-- Fixed with a partial unique index -- only one "in_progress" attempt per
-- assessment+user at a time -- paired with the same unique-constraint +
-- 23505-retry pattern already used for daily_assignments in planner.js,
-- applied to startOrResumeAttempt in src/lib/queries/assessments.js.
-- A partial index (not a full unique constraint on assessment_id+user_id)
-- is used deliberately so a future retake feature can still insert a new
-- attempt once the previous one is graded.

-- Clean up any phantom in_progress duplicates created by the race before
-- this fix, keeping only the most recent in_progress row per assessment+
-- user (a graded row, if one exists, is never touched).
delete from public.assessment_attempts a
where a.status = 'in_progress'
  and exists (
    select 1 from public.assessment_attempts b
    where b.assessment_id = a.assessment_id
      and b.user_id = a.user_id
      and b.status = 'in_progress'
      and b.started_at > a.started_at
  );

create unique index if not exists idx_assessment_attempts_one_in_progress
  on public.assessment_attempts (assessment_id, user_id)
  where (status = 'in_progress');
