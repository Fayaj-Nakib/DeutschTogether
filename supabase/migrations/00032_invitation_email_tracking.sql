-- Comprehensive-overhaul brief, section 20: the admin "Send invitation"
-- button only ever called invite_to_beta(), which inserts an allow-list
-- row in beta_invitations (00015) -- no email was ever actually sent,
-- despite the button's label. This migration adds the columns the new
-- send-beta-invitation Edge Function needs to record what a *real* send
-- attempt actually did, so the admin UI can show the truth (queued/sent/
-- failed, with the real provider error) instead of conflating "authorized
-- on the allow-list" with "the learner was notified."
--
-- These columns are written only by that Edge Function, through the
-- service role (which bypasses RLS entirely, same as every other
-- Edge Function in this project -- see supabase/functions/delete-account).
-- invite_to_beta()/revoke_beta_invitation() (00015) are untouched and keep
-- managing the allow-list itself; they know nothing about email delivery.
alter table public.beta_invitations
  add column if not exists email_status text not null default 'not_sent'
    check (email_status in ('not_sent', 'queued', 'sent', 'failed')),
  add column if not exists email_sent_at timestamptz,
  add column if not exists email_error text,
  add column if not exists email_attempts int not null default 0,
  add column if not exists last_email_attempt_at timestamptz;

comment on column public.beta_invitations.email_status is
  'Real delivery outcome of the last send-beta-invitation Edge Function attempt. Independent of status (pending/accepted/revoked), which only tracks the allow-list/account-creation state and is unaffected if the email itself fails to send.';

comment on column public.beta_invitations.status is
  'pending: allow-listed, no auth.users account yet. accepted: an auth.users account now exists for this email -- either because the learner signed up themselves, or because an invitation email was successfully sent via Supabase''s inviteUserByEmail, which creates the account immediately (unconfirmed) at send time, before the learner has clicked anything. This column alone does not mean the learner has confirmed the email or logged in -- it means an account row exists.';

-- No new grants needed: list_beta_invitations() already does `select *`,
-- so these columns are already exposed to the admin UI through it, and no
-- authenticated client writes to this table directly (00015's policies
-- restrict insert/update/delete to admins already, and the Edge Function
-- bypasses RLS via the service role regardless).
