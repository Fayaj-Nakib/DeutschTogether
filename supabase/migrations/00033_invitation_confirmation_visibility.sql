-- Comprehensive-overhaul brief follow-up: "distinguish account creation,
-- invitation acceptance, and email verification." beta_invitations.status
-- ('pending' -> 'accepted' -> or 'revoked') only ever tracked whether an
-- auth.users row exists for the email -- and since send-beta-invitation
-- (00032) creates that row immediately via inviteUserByEmail, 'accepted'
-- now fires at *send* time, before the learner has clicked anything, not
-- when they actually verify/set a password. There was no way for the
-- admin UI to tell "account created, invite link not yet used" apart
-- from "learner clicked the link and is fully set up" -- both read as
-- plain "accepted".
--
-- Fix: list_beta_invitations() now also returns account_confirmed, read
-- from auth.users.email_confirmed_at (set only once the learner actually
-- clicks either an invite or a signup-confirmation link -- verified
-- empirically against the local stack: a freshly invited, unconfirmed
-- account has email_confirmed_at = null). A SECURITY DEFINER function
-- owned by the migration role can read auth.users directly (verified
-- locally); this is read-only and scoped to is_admin(), the same
-- exposure this function already had for every other beta_invitations
-- column.
--
-- The return type changes (a new column), which `create or replace`
-- cannot do for an existing function -- drop and recreate instead, same
-- effect as 00015's original definition, just with one more column.
drop function if exists public.list_beta_invitations();

create function public.list_beta_invitations()
returns table (
  id uuid,
  email text,
  invited_by uuid,
  note text,
  status text,
  created_at timestamptz,
  accepted_at timestamptz,
  email_status text,
  email_sent_at timestamptz,
  email_error text,
  email_attempts int,
  last_email_attempt_at timestamptz,
  account_confirmed boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select
    bi.id, bi.email, bi.invited_by, bi.note, bi.status, bi.created_at, bi.accepted_at,
    bi.email_status, bi.email_sent_at, bi.email_error, bi.email_attempts, bi.last_email_attempt_at,
    (u.email_confirmed_at is not null) as account_confirmed
  from public.beta_invitations bi
  left join auth.users u on lower(u.email) = bi.email
  where public.is_admin()
  order by bi.created_at desc;
$$;

grant execute on function public.list_beta_invitations() to authenticated;
