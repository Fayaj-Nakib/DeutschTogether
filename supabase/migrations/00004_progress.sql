-- Enrollment, progress tracking, the daily planner, and graded attempts.
-- Every row here is owned by exactly one learner and is never readable by
-- another learner (including group-mates) -- see section 10 of the PRD:
-- members must never automatically see another user's mistakes, writing,
-- assessment answers or complete learning history.

create table if not exists public.enrollments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  course_id uuid not null references public.courses (id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'paused', 'completed')),
  enrolled_at timestamptz not null default now(),
  unique (user_id, course_id)
);

create table if not exists public.lesson_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  status text not null default 'not_started' check (status in ('not_started', 'in_progress', 'completed')),
  score numeric(5, 2),
  started_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (user_id, lesson_id)
);

create table if not exists public.study_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null default 'My study plan',
  days_of_week int[] not null default '{0,2,4,5}',
  session_minutes int not null default 30,
  timezone text not null default 'Asia/Dhaka',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.daily_assignments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  assignment_date date not null,
  lesson_id uuid references public.lessons (id) on delete set null,
  exercise_ids uuid[] not null default '{}',
  flashcards_due_count int not null default 0,
  status text not null default 'pending' check (status in ('pending', 'in_progress', 'completed', 'skipped')),
  generated_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (user_id, assignment_date)
);

create table if not exists public.exercise_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  exercise_id uuid not null references public.exercises (id) on delete cascade,
  daily_assignment_id uuid references public.daily_assignments (id) on delete set null,
  response jsonb not null,
  is_correct boolean,
  score numeric(5, 2),
  attempted_at timestamptz not null default now()
);

create index if not exists idx_enrollments_user on public.enrollments (user_id);
create index if not exists idx_lesson_progress_user on public.lesson_progress (user_id);
create index if not exists idx_lesson_progress_lesson on public.lesson_progress (lesson_id);
create index if not exists idx_daily_assignments_user_date on public.daily_assignments (user_id, assignment_date);
create index if not exists idx_exercise_attempts_user on public.exercise_attempts (user_id);
create index if not exists idx_exercise_attempts_exercise on public.exercise_attempts (exercise_id);

alter table public.enrollments enable row level security;
alter table public.lesson_progress enable row level security;
alter table public.study_plans enable row level security;
alter table public.daily_assignments enable row level security;
alter table public.exercise_attempts enable row level security;

create policy "enrollments: owner rw" on public.enrollments for all
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid());

create policy "lesson_progress: owner rw" on public.lesson_progress for all
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid());

create policy "study_plans: owner rw" on public.study_plans for all
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid());

create policy "daily_assignments: owner rw" on public.daily_assignments for all
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid());

create policy "exercise_attempts: owner rw" on public.exercise_attempts for all
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid());
