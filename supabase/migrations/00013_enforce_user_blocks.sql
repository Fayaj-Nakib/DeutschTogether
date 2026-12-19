-- Found during the beta-readiness audit: blocking a user (user_blocks,
-- added in 00006_groups.sql) only ever wrote a row -- nothing in the app
-- read it back, so the "Block this user" control had no actual effect.
-- Since this app has no general chat or stranger discovery, the one place
-- a block should have real teeth is re-contact through a new invitation:
-- a blocked relationship (in either direction) must not be able to invite
-- each other into a group again. Enforced here, in the same SECURITY
-- DEFINER function that already gates invitation acceptance, rather than
-- in application code, so it can't be bypassed by a modified client.

create or replace function public.accept_group_invitation(invite_token text)
returns uuid -- returns the group_id joined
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
    update public.group_invitations set status = 'expired' where id = inv.id;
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
