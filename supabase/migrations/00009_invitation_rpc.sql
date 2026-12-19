-- Secure invitation acceptance flow.
--
-- group_invitations has no SELECT policy open to a non-member holding only
-- the token (that would let anyone enumerate/guess tokens to probe group
-- existence). Instead, the invite link is resolved through these two
-- SECURITY DEFINER functions, which look the token up internally, confirm
-- it is pending and unexpired, and reveal only the minimum needed to
-- render an "accept / decline" screen or to join.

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
  return query
    select g.id, g.name, p.display_name, i.status, i.expires_at
    from public.group_invitations i
    join public.study_groups g on g.id = i.group_id
    join public.profiles p on p.id = i.invited_by
    where i.token = invite_token;
end;
$$;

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

  insert into public.group_members (group_id, user_id, role, status)
  values (inv.group_id, auth.uid(), 'member', 'active')
  on conflict (group_id, user_id) do update set status = 'active';

  update public.group_invitations
    set status = 'accepted', responded_at = now()
    where id = inv.id;

  return inv.group_id;
end;
$$;

create or replace function public.decline_group_invitation(invite_token text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.group_invitations
    set status = 'declined', responded_at = now()
    where token = invite_token and status = 'pending';
end;
$$;

grant execute on function public.get_invitation_preview(text) to authenticated;
grant execute on function public.accept_group_invitation(text) to authenticated;
grant execute on function public.decline_group_invitation(text) to authenticated;
