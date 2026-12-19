-- Pre-launch audit: explicit EXECUTE privileges on every application-owned
-- function, not left to an assumed default.
--
-- Postgres's own vanilla default grants EXECUTE on a new function to the
-- PUBLIC pseudo-role (meaning every role, including anon) unless revoked.
-- Supabase's own project bootstrap is documented to revoke that and grant
-- EXECUTE to anon/authenticated/service_role explicitly instead (a
-- separate mechanism from the table/sequence default-grant change that
-- 00016_explicit_api_grants.sql addressed, and -- per the same research --
-- not affected by it). That default has almost certainly made every
-- function below already work correctly without this migration. It is
-- made explicit here anyway, for the same reason 00016 made table grants
-- explicit: this specific assumption about the hosted project's defaults
-- cannot be directly tested against it (out of scope for this pass, and
-- destructive/intrusive testing against the live project is explicitly
-- not allowed), so this migration stops relying on it being right,
-- rather than trusting it.
--
-- Pattern for every function: revoke from PUBLIC (removes the "everyone"
-- grant Postgres creates by default) and from anon explicitly (a no-op
-- today -- nothing has ever granted anon anything on these -- kept so
-- this file is also a complete, explicit statement of "anon gets zero
-- function access in this schema", not just tables), then re-grant
-- EXECUTE to authenticated for the functions that are actually meant to
-- be called by a signed-in client, either directly via `.rpc()` or from
-- inside an RLS policy expression (which requires the querying role to
-- have EXECUTE on any function the policy calls, same as any other
-- function reference in a query). The re-grants below are redundant with
-- the explicit grants already in 00009/00010/00015/00016 -- `grant` is
-- idempotent and `revoke ... from public` does not touch a grant made to
-- a specific named role, so this changes nothing those migrations already
-- set up correctly. They're repeated here so this single file is a
-- complete, standalone statement of exactly who can call what.

revoke execute on function
  public.is_admin(uuid),
  public.promote_to_admin(uuid),
  public.demote_admin(uuid),
  public.set_updated_at(),
  public.handle_new_user(),
  public.is_group_member(uuid, uuid),
  public.is_group_owner(uuid, uuid),
  public.get_invitation_preview(text),
  public.accept_group_invitation(text),
  public.decline_group_invitation(text),
  public.get_admin_usage_metrics(),
  public.list_beta_invitations(),
  public.invite_to_beta(text, text),
  public.revoke_beta_invitation(text)
from public, anon;

-- set_updated_at() and handle_new_user() are trigger functions, fired
-- only by the trigger mechanism (profiles_set_updated_at, etc. /
-- on_auth_user_created) -- never called directly by any client, so no
-- role needs an EXECUTE grant on either. Everything else below is called
-- either via `.rpc()` from a signed-in client or from inside an RLS
-- policy expression evaluated under the `authenticated` role.
grant execute on function
  public.is_admin(uuid),
  public.promote_to_admin(uuid),
  public.demote_admin(uuid),
  public.is_group_member(uuid, uuid),
  public.is_group_owner(uuid, uuid),
  public.get_invitation_preview(text),
  public.accept_group_invitation(text),
  public.decline_group_invitation(text),
  public.get_admin_usage_metrics(),
  public.list_beta_invitations(),
  public.invite_to_beta(text, text),
  public.revoke_beta_invitation(text)
to authenticated;
