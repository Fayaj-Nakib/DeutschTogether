-- DeutschTogether: extensions, enums and security-definer helper functions.
-- Helper functions are STABLE/SECURITY DEFINER so RLS policies across many
-- tables can reuse them without each policy re-deriving admin/membership
-- status (and without granting the policy author broader table access).

create extension if not exists pgcrypto;
create extension if not exists pg_trgm;

-- ---------------------------------------------------------------------------
-- Roles
-- ---------------------------------------------------------------------------
-- Role lives in its own table (not a column on profiles) so that ordinary
-- users, who can update their own profiles row, have no column to flip to
-- grant themselves admin. Only promote_to_admin() (below) can insert here,
-- and it requires the caller already be an admin.
create table if not exists public.user_roles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null default 'learner' check (role in ('learner', 'admin')),
  granted_by uuid references auth.users (id),
  granted_at timestamptz not null default now()
);

alter table public.user_roles enable row level security;

create or replace function public.is_admin(uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_roles r where r.user_id = uid and r.role = 'admin'
  );
$$;

create policy "user_roles: self or admin can read"
  on public.user_roles for select
  using (user_id = auth.uid() or public.is_admin());

-- No insert/update/delete policy is granted to regular clients; role grants
-- happen only through promote_to_admin() below (security definer) or the
-- Supabase service role (e.g. for the very first admin, seeded manually).

create or replace function public.promote_to_admin(target_user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'only an existing admin can grant admin role';
  end if;

  insert into public.user_roles (user_id, role, granted_by)
  values (target_user, 'admin', auth.uid())
  on conflict (user_id) do update set role = 'admin', granted_by = auth.uid(), granted_at = now();
end;
$$;

create or replace function public.demote_admin(target_user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'only an existing admin can revoke admin role';
  end if;
  if target_user = auth.uid() then
    raise exception 'cannot demote your own account';
  end if;

  update public.user_roles set role = 'learner' where user_id = target_user;
end;
$$;

-- ---------------------------------------------------------------------------
-- updated_at trigger helper, reused by most tables below
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
