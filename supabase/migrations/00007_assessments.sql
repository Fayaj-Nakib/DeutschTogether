-- Weekly assessments: a question bank per assessment, individual attempts,
-- and per-question answers. Objective question types are auto-graded;
-- speaking/writing use a learner self-assessment rubric (score + notes).

create table if not exists public.assessments (
  id uuid primary key default gen_random_uuid(),
  cefr_level_id uuid not null references public.cefr_levels (id) on delete cascade,
  title text not null,
  week_number int not null check (week_number between 1 and 52),
  status text not null default 'draft' check (status in ('draft', 'published')),
  created_at timestamptz not null default now()
);

create table if not exists public.assessment_questions (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments (id) on delete cascade,
  skill text not null check (skill in ('speaking', 'listening', 'reading', 'writing', 'grammar', 'vocabulary')),
  prompt text not null,
  content jsonb not null default '{}',
  correct_answer jsonb,
  max_score numeric(5, 2) not null default 10,
  grading_mode text not null default 'auto' check (grading_mode in ('auto', 'self', 'manual')),
  rubric text,
  sort_order int not null default 0
);

create table if not exists public.assessment_attempts (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  started_at timestamptz not null default now(),
  submitted_at timestamptz,
  total_score numeric(6, 2),
  max_score numeric(6, 2),
  status text not null default 'in_progress' check (status in ('in_progress', 'submitted', 'graded'))
);

create table if not exists public.assessment_answers (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.assessment_attempts (id) on delete cascade,
  question_id uuid not null references public.assessment_questions (id) on delete cascade,
  response jsonb not null,
  score numeric(5, 2),
  graded_by text check (graded_by in ('auto', 'self', 'manual')),
  feedback text,
  unique (attempt_id, question_id)
);

create index if not exists idx_assessment_questions_assessment on public.assessment_questions (assessment_id);
create index if not exists idx_assessment_attempts_user on public.assessment_attempts (user_id);
create index if not exists idx_assessment_answers_attempt on public.assessment_answers (attempt_id);

alter table public.assessments enable row level security;
alter table public.assessment_questions enable row level security;
alter table public.assessment_attempts enable row level security;
alter table public.assessment_answers enable row level security;

create policy "assessments: published visible to authenticated" on public.assessments for select to authenticated
  using (status = 'published' or public.is_admin());
create policy "assessments: admin can write" on public.assessments for all
  using (public.is_admin()) with check (public.is_admin());

create policy "assessment_questions: visible with published assessment" on public.assessment_questions for select to authenticated
  using (
    exists (select 1 from public.assessments a where a.id = assessment_id and a.status = 'published')
    or public.is_admin()
  );
create policy "assessment_questions: admin can write" on public.assessment_questions for all
  using (public.is_admin()) with check (public.is_admin());

-- Attempts and answers are strictly private to their owner: a classmate or
-- group-mate never gets automatic access to another learner's assessment
-- answers or scores.
create policy "assessment_attempts: owner rw" on public.assessment_attempts for all
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid());

create policy "assessment_answers: owner rw" on public.assessment_answers for all
  using (
    exists (select 1 from public.assessment_attempts at where at.id = attempt_id and at.user_id = auth.uid())
    or public.is_admin()
  )
  with check (
    exists (select 1 from public.assessment_attempts at where at.id = attempt_id and at.user_id = auth.uid())
  );
