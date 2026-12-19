-- Private beta access control.
--
-- Hiding the /signup link is not access control -- anyone who finds the URL
-- (or calls the GoTrue/PostgREST APIs directly, skipping the frontend
-- entirely) could still create an account. Real enforcement has to live
-- where account creation actually happens: the handle_new_user() trigger
-- that already fires, inside the same transaction, for every row inserted
-- into auth.users (see 00002_identity.sql). Raising an exception there
-- rolls back that whole transaction, so Supabase's signUp() call fails and
-- no auth.users row, and no profile, is ever created for an email that
-- isn't on the allow-list -- this holds no matter what client calls it.

create table if not exists public.beta_invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  invited_by uuid references public.profiles (id) on delete set null,
  note text check (char_length(note) <= 280),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked')),
  created_at timestamptz not null default now(),
  accepted_at timestamptz
);

alter table public.beta_invitations enable row level security;

-- Purely an admin-managed allow-list: a learner has no row here that is
-- "theirs" to read (their own email isn't guaranteed to be the signed-in
-- user yet when this matters -- enforcement happens pre-signup), so there
-- is no self-service select/insert/update policy at all, only admin.
create policy "beta_invitations: admin can select"
  on public.beta_invitations for select
  using (public.is_admin());

create policy "beta_invitations: admin can insert"
  on public.beta_invitations for insert
  with check (public.is_admin());

create policy "beta_invitations: admin can update"
  on public.beta_invitations for update
  using (public.is_admin())
  with check (public.is_admin());

create policy "beta_invitations: admin can delete"
  on public.beta_invitations for delete
  using (public.is_admin());

-- ---------------------------------------------------------------------------
-- Enforcement: replace handle_new_user() to reject uninvited emails before
-- creating a profile. The trigger itself (on_auth_user_created, defined in
-- 00002_identity.sql) is unchanged; only the function body changes, which
-- keeps this an append-only migration.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  invite record;
begin
  select * into invite
    from public.beta_invitations
    where lower(email) = lower(new.email) and status in ('pending', 'accepted')
    for update;

  if invite is null then
    raise exception 'DEUTSCHTOGETHER_BETA_INVITE_REQUIRED: this is a private beta; ask an existing member for an invitation';
  end if;

  update public.beta_invitations
    set status = 'accepted', accepted_at = now()
    where id = invite.id;

  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1)));

  insert into public.learner_preferences (user_id)
  values (new.id);

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin-only RPCs to manage the allow-list, mirroring promote_to_admin()'s
-- pattern: callable by any authenticated client, but self-checking admin
-- status inside a SECURITY DEFINER body rather than relying on a table
-- policy a learner could otherwise probe.
-- ---------------------------------------------------------------------------
create or replace function public.list_beta_invitations()
returns setof public.beta_invitations
language sql
stable
security definer
set search_path = public
as $$
  select * from public.beta_invitations
  where public.is_admin()
  order by created_at desc;
$$;

create or replace function public.invite_to_beta(invite_email text, invite_note text default null)
returns public.beta_invitations
language plpgsql
security definer
set search_path = public
as $$
declare
  result public.beta_invitations;
  cleaned_email text := lower(trim(invite_email));
begin
  if not public.is_admin() then
    raise exception 'only an admin can send a beta invitation';
  end if;
  if cleaned_email = '' or cleaned_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'enter a valid email address';
  end if;

  insert into public.beta_invitations (email, invited_by, note)
  values (cleaned_email, auth.uid(), invite_note)
  on conflict (email) do update
    set status = 'pending', note = excluded.note, invited_by = excluded.invited_by
    where public.beta_invitations.status = 'revoked'
  returning * into result;

  if result is null then
    select * into result from public.beta_invitations where email = cleaned_email;
  end if;

  return result;
end;
$$;

create or replace function public.revoke_beta_invitation(invite_email text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'only an admin can revoke a beta invitation';
  end if;

  update public.beta_invitations
    set status = 'revoked'
    where lower(email) = lower(trim(invite_email)) and status = 'pending';
end;
$$;

grant execute on function public.list_beta_invitations() to authenticated;
grant execute on function public.invite_to_beta(text, text) to authenticated;
grant execute on function public.revoke_beta_invitation(text) to authenticated;
