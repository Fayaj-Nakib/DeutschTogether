-- Notifications, abuse reports, and general user feedback.

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null check (type in (
    'invitation', 'session_reminder', 'assignment_ready', 'review_due',
    'group_update', 'admin_notice'
  )),
  title text not null,
  body text,
  link text,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_user on public.notifications (user_id, is_read);

alter table public.notifications enable row level security;

create policy "notifications: owner rw" on public.notifications for all
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());

-- ---------------------------------------------------------------------------
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  reported_user_id uuid references public.profiles (id) on delete set null,
  group_id uuid references public.study_groups (id) on delete set null,
  session_id uuid references public.practice_sessions (id) on delete set null,
  reason text not null check (char_length(reason) between 1 and 120),
  description text,
  status text not null default 'open' check (status in ('open', 'reviewed', 'actioned', 'dismissed')),
  reviewed_by uuid references public.profiles (id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_reports_status on public.reports (status);

alter table public.reports enable row level security;

create policy "reports: reporter can select own" on public.reports for select
  using (reporter_id = auth.uid() or public.is_admin());
create policy "reports: authenticated can create" on public.reports for insert to authenticated
  with check (reporter_id = auth.uid());
create policy "reports: admin can update" on public.reports for update
  using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------------------
create table if not exists public.user_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete set null,
  category text not null default 'general' check (category in ('bug', 'idea', 'content', 'general')),
  message text not null check (char_length(message) between 1 and 2000),
  created_at timestamptz not null default now()
);

alter table public.user_feedback enable row level security;

create policy "user_feedback: self can select own" on public.user_feedback for select
  using (user_id = auth.uid() or public.is_admin());
create policy "user_feedback: authenticated can create" on public.user_feedback for insert to authenticated
  with check (user_id = auth.uid());
