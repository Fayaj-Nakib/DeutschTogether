-- Anonymised, aggregate-only usage metrics for the admin dashboard. No
-- function here returns any row that can be tied back to one person; every
-- result is a count or an average.

create or replace function public.get_admin_usage_metrics()
returns table (
  total_learners bigint,
  active_learners_7d bigint,
  total_lessons_completed bigint,
  total_study_minutes_logged bigint,
  total_flashcard_reviews bigint,
  total_active_groups bigint,
  total_open_reports bigint
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'admin only';
  end if;

  return query
  select
    (select count(*) from public.profiles),
    (select count(distinct user_id) from public.exercise_attempts where attempted_at > now() - interval '7 days'),
    (select count(*) from public.lesson_progress where status = 'completed'),
    (select coalesce(sum(duration_minutes), 0) from public.practice_sessions where status = 'completed'),
    (select count(*) from public.flashcard_reviews),
    (select count(*) from public.study_groups where is_active = true),
    (select count(*) from public.reports where status = 'open');
end;
$$;

grant execute on function public.get_admin_usage_metrics() to authenticated;
