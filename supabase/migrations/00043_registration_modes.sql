-- Class-scale registration: three administrator-configurable modes, so a
-- teacher can register a whole class without sending one individual email
-- invitation per student.
--
-- Individual email invitations (beta_invitations, 00015) do not scale to a
-- class: every single student needs their own invite_to_beta() call and
-- their own delivered email before they can sign up at all. This migration
-- adds two more paths, selectable by an admin, that coexist with the
-- existing allow-list rather than replacing it (so every already-sent
-- invitation, pending or accepted, keeps working exactly as before,
-- regardless of which mode is active):
--
--   invite_only -- today's exact behaviour: only an email already on the
--                  beta_invitations allow-list may sign up.
--   link        -- the above, PLUS any signup that carries a valid,
--                  unexpired, unrevoked, not-yet-exhausted registration
--                  link token. The new default.
--   open        -- no gate at all; anyone may self-register.
--
-- A single settings row (registration_settings) holds the active mode.
-- registration_links holds one row per admin-generated link: a random
-- token, a human label, optional expiry and optional max use count, plus a
-- use_count the signup trigger increments atomically (locked with `for
-- update`, same pattern 00015 already uses for beta_invitations, so two
-- concurrent signups against a link one use away from its limit can never
-- both succeed).
--
-- Real enforcement, as with the beta gate, lives in handle_new_user()
-- (fires inside the same transaction as the auth.users insert, so it holds
-- regardless of which client calls signUp() -- see 00015's own header
-- comment). The signup page's own pre-checks (get_registration_mode(),
-- validate_registration_link()) exist only to give an honest, specific
-- error before the learner fills in a whole form, same as every other
-- client-side guard in this app (docs/ARCHITECTURE.md): never the actual
-- security boundary.

create table public.registration_settings (
  -- Singleton pattern: id's own CHECK only ever admits the value `true`,
  -- and it is the primary key, so this table can never hold more than the
  -- one row this migration inserts below.
  id boolean primary key default true check (id),
  registration_mode text not null default 'link'
    check (registration_mode in ('invite_only', 'link', 'open')),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.registration_settings (id, registration_mode)
values (true, 'link')
on conflict (id) do nothing;

alter table public.registration_settings enable row level security;

create policy "registration_settings: admin can select"
  on public.registration_settings for select
  using (public.is_admin());

create policy "registration_settings: admin can update"
  on public.registration_settings for update
  using (public.is_admin())
  with check (public.is_admin());

-- No insert/delete policy: the one row above is permanent; nothing ever
-- creates a second one or removes the only one.

create table public.registration_links (
  id uuid primary key default gen_random_uuid(),
  token text not null unique,
  label text not null check (char_length(label) between 1 and 120),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  max_uses int check (max_uses is null or max_uses > 0),
  use_count int not null default 0,
  status text not null default 'active' check (status in ('active', 'revoked')),
  last_used_at timestamptz
);

alter table public.registration_links enable row level security;

create policy "registration_links: admin can select"
  on public.registration_links for select
  using (public.is_admin());

create policy "registration_links: admin can insert"
  on public.registration_links for insert
  with check (public.is_admin());

create policy "registration_links: admin can update"
  on public.registration_links for update
  using (public.is_admin())
  with check (public.is_admin());

-- No delete policy: revoking (status = 'revoked') is the supported way to
-- retire a link, which preserves its row and use_count for the admin's own
-- audit trail, same as beta_invitations rows are never deleted either.

-- ---------------------------------------------------------------------------
-- Explicit Data-API grants (AGENTS.md rule 2 / 00016_explicit_api_grants.sql
-- -- a table-level GRANT is checked before RLS, and this hosted project's
-- Supabase defaults do not auto-grant one). `anon` gets nothing on either
-- table: every anon-reachable read below goes through a SECURITY DEFINER
-- function, never direct table access -- the same invariant 00016
-- establishes for every other table in this schema.
-- ---------------------------------------------------------------------------
grant select, update on public.registration_settings to authenticated;
grant select, insert, update on public.registration_links to authenticated;

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------

-- The only two functions in this schema callable by `anon`: the signup
-- page is visited before any session exists, and needs to know the active
-- mode (to decide whether to show a plain form, a "you need a link" notice,
-- etc.) and whether a `?link=` token in the URL is actually usable, before
-- the visitor fills in a whole form and gets a generic rejection at submit
-- time. Neither leaks anything beyond "is this mode/token currently valid"
-- -- no email addresses, no other link's existence, no admin-only data.
create or replace function public.get_registration_mode()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select registration_mode from public.registration_settings where id = true;
$$;

create or replace function public.validate_registration_link(link_token text)
returns table (valid boolean, reason text, label text)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  link record;
begin
  select * into link from public.registration_links where token = link_token;

  if link is null then
    return query select false, 'not_found'::text, null::text;
  elsif link.status = 'revoked' then
    return query select false, 'revoked'::text, link.label;
  elsif link.expires_at is not null and link.expires_at <= now() then
    return query select false, 'expired'::text, link.label;
  elsif link.max_uses is not null and link.use_count >= link.max_uses then
    return query select false, 'exhausted'::text, link.label;
  else
    return query select true, 'ok'::text, link.label;
  end if;
end;
$$;

-- Admin-only actions below, callable by any authenticated client, same as
-- invite_to_beta()/revoke_beta_invitation() (00015): each self-checks
-- is_admin() inside its own SECURITY DEFINER body rather than relying on a
-- table policy a learner could otherwise probe via .rpc().
create or replace function public.set_registration_mode(new_mode text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'only an admin can change the registration mode';
  end if;
  if new_mode not in ('invite_only', 'link', 'open') then
    raise exception 'invalid registration mode: %', new_mode;
  end if;

  update public.registration_settings
    set registration_mode = new_mode, updated_by = auth.uid(), updated_at = now()
    where id = true;
end;
$$;

create or replace function public.create_registration_link(
  link_label text,
  link_expires_at timestamptz default null,
  link_max_uses int default null
)
returns public.registration_links
language plpgsql
security definer
set search_path = public
as $$
declare
  result public.registration_links;
  cleaned_label text := trim(link_label);
begin
  if not public.is_admin() then
    raise exception 'only an admin can create a registration link';
  end if;
  if cleaned_label = '' then
    raise exception 'enter a label for this registration link';
  end if;
  if link_max_uses is not null and link_max_uses < 1 then
    raise exception 'max uses must be a positive number';
  end if;

  insert into public.registration_links (token, label, created_by, expires_at, max_uses)
  -- 24 random bytes (192 bits) as hex: no +/= characters to URL-encode,
  -- unlike base64, and far more entropy than brute-forcing is remotely
  -- feasible against regardless of this RPC having no bespoke rate limit.
  -- `extensions.` is required: this project's pgcrypto (00001) is
  -- installed into the `extensions` schema, not `public`, so
  -- gen_random_bytes() is not reachable through this function's own
  -- `search_path = public` without schema-qualifying it (confirmed by
  -- this migration's own local testing -- gen_random_uuid(), used
  -- elsewhere in this codebase, never hit this because it has been a
  -- built-in Postgres function, not part of pgcrypto, since Postgres 13).
  values (encode(extensions.gen_random_bytes(24), 'hex'), cleaned_label, auth.uid(), link_expires_at, link_max_uses)
  returning * into result;

  return result;
end;
$$;

create or replace function public.revoke_registration_link(link_token text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'only an admin can revoke a registration link';
  end if;

  update public.registration_links
    set status = 'revoked'
    where token = link_token and status = 'active';
end;
$$;

create or replace function public.list_registration_links()
returns setof public.registration_links
language sql
stable
security definer
set search_path = public
as $$
  select * from public.registration_links
  where public.is_admin()
  order by created_at desc;
$$;

-- Supabase grants EXECUTE on every new function to anon/authenticated/
-- service_role individually at creation time (confirmed empirically while
-- fixing 00041/00042 -- a bare "revoke ... from public" does not undo
-- that), so every grant below is explicit about exactly which of those
-- roles should keep it, not left to that default.
revoke execute on function
  public.get_registration_mode(),
  public.validate_registration_link(text),
  public.set_registration_mode(text),
  public.create_registration_link(text, timestamptz, int),
  public.revoke_registration_link(text),
  public.list_registration_links()
from public, anon, authenticated, service_role;

grant execute on function
  public.get_registration_mode(),
  public.validate_registration_link(text)
to anon, authenticated;

grant execute on function
  public.set_registration_mode(text),
  public.create_registration_link(text, timestamptz, int),
  public.revoke_registration_link(text),
  public.list_registration_links()
to authenticated;

-- ---------------------------------------------------------------------------
-- handle_new_user(): extend the beta gate (00015) with the two new paths.
-- The individual allow-list is checked first and unconditionally -- so
-- every already-pending or already-accepted invitation keeps working no
-- matter which mode is active, exactly as it did before this migration.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  invite record;
  active_mode text;
  supplied_token text;
  link record;
begin
  select registration_mode into active_mode from public.registration_settings where id = true;
  active_mode := coalesce(active_mode, 'link'); -- defensive; the seeded row always exists

  if active_mode <> 'open' then
    select * into invite
      from public.beta_invitations
      where lower(email) = lower(new.email) and status in ('pending', 'accepted')
      for update;

    -- Deliberately tested only in this negative form. beta_invitations has
    -- nullable columns (invited_by, note, accepted_at), so a *found* row is
    -- a row type with a mix of null and non-null fields -- and per the SQL
    -- standard's composite-row NULL semantics, "ROW IS NOT NULL" is true
    -- only when EVERY field is non-null, not simply "a row was found". A
    -- mixed-nullness row makes both "IS NULL" and "IS NOT NULL" false
    -- simultaneously, which silently sent every signup down the wrong
    -- branch here when this was first written as `if invite is not null
    -- then ... else ...` (caught by this migration's own local testing,
    -- not assumed correct). "IS NULL" has no such ambiguity: a genuinely
    -- not-found SELECT INTO leaves every field null, so this check alone
    -- correctly distinguishes "found" from "not found" -- the same
    -- negative-only pattern 00015's original version of this function
    -- already used for exactly this reason.
    if invite is null then
      if active_mode = 'link' then
        supplied_token := new.raw_user_meta_data ->> 'registration_link_token';

        if supplied_token is null or supplied_token = '' then
          raise exception 'DEUTSCHTOGETHER_LINK_REQUIRED: registration needs an invitation link or a direct invite -- ask whoever runs your class or group for the link';
        end if;

        select * into link
          from public.registration_links
          where token = supplied_token and status = 'active'
          for update;

        if link is null
           or (link.expires_at is not null and link.expires_at <= now())
           or (link.max_uses is not null and link.use_count >= link.max_uses) then
          raise exception 'DEUTSCHTOGETHER_LINK_INVALID: this registration link is no longer valid -- it may have expired, been revoked, or already reached its use limit';
        end if;

        update public.registration_links
          set use_count = use_count + 1, last_used_at = now()
          where id = link.id;
      else
        -- active_mode = 'invite_only' and no allow-list match.
        raise exception 'DEUTSCHTOGETHER_BETA_INVITE_REQUIRED: this is a private beta; ask an existing member for an invitation';
      end if;
    else
      update public.beta_invitations
        set status = 'accepted', accepted_at = now()
        where id = invite.id;
    end if;
  end if;

  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1)));

  insert into public.learner_preferences (user_id)
  values (new.id);

  return new;
end;
$$;
