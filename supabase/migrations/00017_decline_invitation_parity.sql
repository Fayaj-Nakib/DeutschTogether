-- Pre-launch audit finding: decline_group_invitation() (00009_invitation_rpc.sql)
-- had none of accept_group_invitation()'s defensive checks (00009, fixed
-- for blocking in 00013), even though both act on the same token and the
-- same table. Reviewed each gap individually rather than copying accept's
-- checks wholesale:
--
-- - Authentication (auth.uid() is null): missing. EXECUTE on this
--   function has only ever been granted to `authenticated`, so an anon
--   connection is already rejected before reaching this body -- but a
--   defensive check here costs nothing and matches accept's posture for
--   the same low-probability crafted-JWT scenario (a validly-signed JWT
--   with role=authenticated but no `sub` claim). Added.
-- - Expiry: missing. An invitation past its `expires_at` could still be
--   "declined" (status pending -> declined) rather than being rejected.
--   Added: reject with an exception, same condition accept() already
--   checks. (The persisted "mark it expired in the status column" part of
--   this -- not the rejection itself -- turned out to need a different
--   home entirely; see 00019_invitation_expiry_persistence.sql.)
-- - Blocked-user enforcement: reviewed and deliberately NOT added. accept()
--   blocks a blocked relationship from completing (joining a group
--   together again); decline() only ever closes an invitation out, never
--   creates any new relationship or contact. Requiring an unblock before
--   a blocked person can even decline a stale invitation would leave it
--   stuck pending indefinitely for them with no upside -- so this gap, on
--   review, is correct existing behavior, not a bug.
create or replace function public.decline_group_invitation(invite_token text)
returns void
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
    raise exception 'must be signed in to decline an invitation';
  end if;

  update public.group_invitations
    set status = 'declined', responded_at = now()
    where id = inv.id;
end;
$$;

-- CREATE OR REPLACE preserves the function's existing grants (AGENTS.md
-- rule 4 note: this is why replacing a function body, unlike a table
-- column, doesn't require re-granting EXECUTE) -- already `authenticated`
-- only, from 00009_invitation_rpc.sql. No grant change needed here.
