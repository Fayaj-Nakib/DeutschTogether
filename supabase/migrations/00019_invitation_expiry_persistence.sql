-- Fixes a real, pre-existing bug surfaced while writing a regression test
-- for 00017's decline-expiry check (see tests/integration/rls.test.js):
-- accept_group_invitation() (00009_invitation_rpc.sql, already applied to
-- the hosted project) has always contained
--
--   if inv.expires_at < now() then
--     update public.group_invitations set status = 'expired' where id = inv.id;
--     raise exception 'invitation has expired';
--   end if;
--
-- which looks like it lazily marks a stale invitation 'expired' before
-- rejecting the attempt. It never actually did. In PL/pgSQL, an exception
-- that propagates out of a function uncaught aborts the whole enclosing
-- transaction -- for a single Supabase RPC call, that's the entire call --
-- which rolls back *every* write made during that call, including the
-- `update` statement that ran immediately before the `raise`. The row's
-- `status` column was always left as `'pending'`; only the rejection
-- itself (the thrown exception) ever had any real effect. This is not a
-- security hole -- expired invitations were, and still are, correctly
-- rejected on every attempt, because the `expires_at < now()` check is
-- re-evaluated live each call rather than trusting the stored status -- but
-- it meant the status column silently lied, which matters because
-- `src/app/(app)/groups/page.js` counts `status === "pending"` invitations
-- for the group owner's own UI, so a stale invitation stayed counted as
-- "pending" forever instead of aging out to "expired".
--
-- There is no way to make a write durably commit from inside a PL/pgSQL
-- function that then raises an uncaught exception -- that would need an
-- autonomous transaction (dblink/pg_background), which this project does
-- not take on for one cosmetic status flip. The actual fix: move the
-- lazy-expire write to the one invitation RPC that never raises and is
-- always called first in the real UI flow before either accept or decline
-- -- get_invitation_preview() (src/app/(app)/groups/page.js's AcceptInvite
-- component calls it to render the accept/decline screen, before either
-- button is even clickable). Writing it there means it actually commits as
-- part of that call's normal, successful completion. accept()'s and now
-- decline()'s (00017) own `expires_at < now()` check remains the real
-- security-relevant rejection and needs no change.
create or replace function public.get_invitation_preview(invite_token text)
returns table (
  group_id uuid,
  group_name text,
  invited_by_name text,
  status text,
  expires_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Table alias + qualified columns are required here, not stylistic:
  -- this function's own RETURNS TABLE output columns (group_id, status,
  -- etc.) are implicitly in scope as PL/pgSQL identifiers for the rest of
  -- the function body, so an unqualified `status` in the WHERE clause
  -- below is genuinely ambiguous between that output column and
  -- group_invitations.status -- confirmed by hand against the local
  -- database (`ERROR: column reference "status" is ambiguous`) before
  -- this fix, not assumed.
  update public.group_invitations gi
    set status = 'expired'
    where gi.token = invite_token and gi.status = 'pending' and gi.expires_at < now();

  return query
    select g.id, g.name, p.display_name, i.status, i.expires_at
    from public.group_invitations i
    join public.study_groups g on g.id = i.group_id
    join public.profiles p on p.id = i.invited_by
    where i.token = invite_token;
end;
$$;

create or replace function public.accept_group_invitation(invite_token text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  inv record;
begin
  select * into inv from public.group_invitations where token = invite_token for update;

  if inv is null then
    raise exception 'invitation not found';
  end if;
  if inv.status <> 'pending' then
    raise exception 'invitation is no longer pending';
  end if;
  if inv.expires_at < now() then
    raise exception 'invitation has expired';
  end if;
  if auth.uid() is null then
    raise exception 'must be signed in to accept an invitation';
  end if;
  if exists (
    select 1 from public.user_blocks
    where (blocker_id = auth.uid() and blocked_id = inv.invited_by)
       or (blocker_id = inv.invited_by and blocked_id = auth.uid())
  ) then
    raise exception 'this invitation cannot be accepted';
  end if;

  insert into public.group_members (group_id, user_id, role, status)
  values (inv.group_id, auth.uid(), 'member', 'active')
  on conflict (group_id, user_id) do update set status = 'active';

  update public.group_invitations
    set status = 'accepted', responded_at = now()
    where id = inv.id;

  return inv.group_id;
end;
$$;

-- CREATE OR REPLACE preserves each function's existing grants (both are
-- already `authenticated`-only, from 00009_invitation_rpc.sql) -- no grant
-- statement needed here.
