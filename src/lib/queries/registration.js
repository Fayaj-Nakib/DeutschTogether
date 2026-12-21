// Pre-auth registration-mode queries, used by the signup page before any
// session exists. Kept out of queries/admin.js on purpose -- these two
// calls are the only ones in this codebase meant to work for `anon`,
// everything else in admin.js assumes a signed-in admin (see
// supabase/migrations/00043_registration_modes.sql for the grants).

/**
 * The admin-configured registration mode: 'invite_only', 'link' (the
 * default), or 'open'. Determines what the signup page shows before the
 * visitor submits anything.
 */
export async function getRegistrationMode(supabase) {
  const { data, error } = await supabase.rpc("get_registration_mode");
  if (error) throw error;
  return data;
}

/**
 * Checks a `?link=` token from the signup URL against the server, without
 * attempting a signup. Returns { valid, reason, label } -- reason is one
 * of 'ok' | 'not_found' | 'revoked' | 'expired' | 'exhausted'. This is a
 * UX pre-check only, same as every other client-side guard in this app
 * (docs/ARCHITECTURE.md) -- handle_new_user() re-validates the token at
 * actual signup time regardless of what this returns, so a link revoked
 * or exhausted in the few seconds between this check and submission is
 * still correctly rejected there, not just here.
 */
export async function validateRegistrationLink(supabase, token) {
  const { data, error } = await supabase.rpc("validate_registration_link", { link_token: token });
  if (error) throw error;
  return data?.[0] ?? { valid: false, reason: "not_found", label: null };
}
