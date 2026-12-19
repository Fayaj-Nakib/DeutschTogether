-- Profiles and learner preferences. One row per auth.users row, created by
-- the handle_new_user trigger so the app never has to orchestrate a
-- separate "create profile" step after signup.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 60),
  avatar_emoji text not null default '🌱',
  timezone text not null default 'Asia/Dhaka',
  preferred_explanation_language text not null default 'en' check (preferred_explanation_language in ('en', 'bn', 'de')),
  bio text check (char_length(bio) <= 280),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Private by default: a learner can read their own profile. Group-mates can
-- read each other's *display* profile (name/avatar/bio/timezone) only,
-- enforced here by only exposing those columns through this table at all
-- (no email, no raw auth data lives on profiles). No public search policy
-- exists anywhere in this schema.
create policy "profiles: self can select"
  on public.profiles for select
  using (id = auth.uid());

-- NOTE: the "group-mates can read each other's profile" policy is added in
-- 00006_groups.sql, once public.group_members exists.

create policy "profiles: admin can select"
  on public.profiles for select
  using (public.is_admin());

create policy "profiles: self can insert"
  on public.profiles for insert
  with check (id = auth.uid());

create policy "profiles: self can update"
  on public.profiles for update
  using (id = auth.uid())
  with check (id = auth.uid());

create policy "profiles: self can delete"
  on public.profiles for delete
  using (id = auth.uid());

-- ---------------------------------------------------------------------------
create table if not exists public.learner_preferences (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  current_level_code text not null default 'A1' check (current_level_code in ('A1', 'A2', 'B1', 'B2')),
  target_level_code text not null default 'B1' check (target_level_code in ('A1', 'A2', 'B1', 'B2')),
  learning_goals text[] not null default '{}',
  available_minutes_per_day int not null default 30 check (available_minutes_per_day between 5 and 240),
  preferred_study_days int[] not null default '{0,2,4,5}', -- 0=Sun ... 6=Sat
  start_date date not null default current_date,
  updated_at timestamptz not null default now()
);

alter table public.learner_preferences enable row level security;

create trigger learner_preferences_set_updated_at
  before update on public.learner_preferences
  for each row execute function public.set_updated_at();

create policy "learner_preferences: self can select"
  on public.learner_preferences for select
  using (user_id = auth.uid());

create policy "learner_preferences: admin can select"
  on public.learner_preferences for select
  using (public.is_admin());

create policy "learner_preferences: self can upsert"
  on public.learner_preferences for insert
  with check (user_id = auth.uid());

create policy "learner_preferences: self can update"
  on public.learner_preferences for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "learner_preferences: self can delete"
  on public.learner_preferences for delete
  using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Auto-create profile + default preferences on signup.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1)));

  insert into public.learner_preferences (user_id)
  values (new.id);

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
