// Comprehensive-overhaul brief, section 20: makes the admin "Send
// invitation" button actually true. Previously the button called only
// invite_to_beta() (00015_beta_invitations.sql), which inserts an
// allow-list row and nothing else -- no email was ever sent. This
// function is the one privileged place that both authorizes the email on
// the allow-list AND genuinely attempts delivery, via Supabase Auth's own
// inviteUserByEmail (reuses whatever SMTP provider is configured for this
// project per docs/DEPLOYMENT.md Step 1b -- no new third-party account or
// credentials needed). It never claims delivery that didn't happen: every
// outcome, success or failure, is recorded on beta_invitations
// (00032_invitation_email_tracking.sql) and returned to the caller so the
// admin UI can show the real state and a "copy signup link" fallback.
//
// inviteUserByEmail creates the auth.users row immediately (unconfirmed)
// at send time, which is why the allow-list row is upserted to 'pending'
// *before* calling it -- handle_new_user() (00015) enforces the beta gate
// on that insert exactly as it does for a self-service signup, so this
// path can never bypass the invitation requirement.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 10;
const RESEND_COOLDOWN_MS = 30_000;
const attempts = new Map<string, number[]>();

// See delete-account/index.ts for why both the modern and legacy key
// names are read here, in that order.
function readKey(jsonDictVar: string, legacyVar: string): string {
  const dict = Deno.env.get(jsonDictVar);
  if (dict) {
    try {
      const parsed = JSON.parse(dict);
      if (typeof parsed?.default === "string" && parsed.default) {
        return parsed.default;
      }
    } catch {
      // fall through to the legacy variable
    }
  }
  const legacy = Deno.env.get(legacyVar);
  if (legacy) return legacy;
  throw new Error(`Neither ${jsonDictVar} nor ${legacyVar} is set in this function's environment`);
}

const getPublishableKey = () => readKey("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY");
const getSecretKey = () => readKey("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY");

function isRateLimited(key: string): boolean {
  const now = Date.now();
  const recent = (attempts.get(key) ?? []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
  recent.push(now);
  attempts.set(key, recent);
  return recent.length > RATE_LIMIT_MAX;
}

const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return json({ error: "Missing Authorization header" }, 401);
    }

    // Verify the caller's own identity against their own token, same
    // pattern as delete-account -- this is NOT the service role yet.
    const callerClient = createClient(Deno.env.get("SUPABASE_URL")!, getPublishableKey(), {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userError } = await callerClient.auth.getUser();
    if (userError || !userData?.user) {
      return json({ error: "Invalid session" }, 401);
    }

    if (isRateLimited(`send-beta-invitation:${userData.user.id}`)) {
      return json({ error: "Too many invitations sent. Wait a minute and try again." }, 429);
    }

    // Admin check runs as the caller (their own JWT, not the service
    // role), so it goes through the same is_admin() helper every RLS
    // policy already trusts -- no separate admin check to keep in sync.
    const { data: isAdmin, error: adminCheckError } = await callerClient.rpc("is_admin");
    if (adminCheckError || !isAdmin) {
      return json({ error: "Only an admin can send a beta invitation" }, 403);
    }

    const body = await req.json().catch(() => ({}));
    const email = String(body.email ?? "").trim().toLowerCase();
    const note = typeof body.note === "string" && body.note.trim() ? body.note.trim().slice(0, 280) : null;
    const redirectTo = typeof body.redirectTo === "string" && body.redirectTo ? body.redirectTo : undefined;

    if (!EMAIL_PATTERN.test(email)) {
      return json({ error: "Enter a valid email address" }, 400);
    }

    // Everything from here on needs the service role: writing
    // beta_invitations' email-tracking columns bypasses RLS (00015 grants
    // admins read/write on the *allow-list* columns, but these tracking
    // columns are meant to be written only by this trusted function, not
    // even by an admin's own client), and inviteUserByEmail is itself a
    // service-role-only Admin API call.
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, getSecretKey());

    const { data: existing, error: existingError } = await admin
      .from("beta_invitations")
      .select("*")
      .eq("email", email)
      .maybeSingle();
    if (existingError) return json({ error: existingError.message }, 500);

    if (existing?.status === "accepted") {
      // An account already exists for this email -- inviteUserByEmail
      // would just error "User already registered". Nothing to send;
      // tell the admin plainly rather than attempting and failing.
      return json({
        invitation: existing,
        emailSent: false,
        error: "This email already has an account. There is nothing to (re)invite.",
      });
    }

    if (existing?.last_email_attempt_at) {
      const elapsed = Date.now() - new Date(existing.last_email_attempt_at).getTime();
      if (elapsed < RESEND_COOLDOWN_MS) {
        return json(
          { error: `Wait ${Math.ceil((RESEND_COOLDOWN_MS - elapsed) / 1000)}s before resending to this address.` },
          429
        );
      }
    }

    // Authorize on the allow-list first (status -> 'pending' if it was
    // 'revoked' or didn't exist yet; leave 'pending' as-is on a resend),
    // *before* calling inviteUserByEmail -- handle_new_user() checks this
    // row the moment the Admin API inserts the auth.users row below, so
    // the order here is load-bearing, not cosmetic.
    const { data: authorized, error: authorizeError } = await admin
      .from("beta_invitations")
      .upsert(
        {
          email,
          invited_by: userData.user.id,
          note,
          status: "pending",
          email_status: "queued",
          last_email_attempt_at: new Date().toISOString(),
        },
        { onConflict: "email" }
      )
      .select()
      .single();
    if (authorizeError) return json({ error: authorizeError.message }, 500);

    const { error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
      redirectTo,
      data: note ? { display_name: note } : undefined,
    });

    const attemptCount = (authorized.email_attempts ?? 0) + 1;

    if (inviteError) {
      const { data: failed } = await admin
        .from("beta_invitations")
        .update({
          email_status: "failed",
          email_error: inviteError.message,
          email_attempts: attemptCount,
        })
        .eq("email", email)
        .select()
        .single();
      return json(
        {
          invitation: failed ?? authorized,
          emailSent: false,
          error: `${email} is authorized to register, but the invitation email could not be sent: ${inviteError.message}. Use "Copy signup link" below to share it directly instead.`,
        },
        200
      );
    }

    const { data: sent, error: sentUpdateError } = await admin
      .from("beta_invitations")
      .update({
        email_status: "sent",
        email_sent_at: new Date().toISOString(),
        email_error: null,
        email_attempts: attemptCount,
      })
      .eq("email", email)
      .select()
      .single();
    if (sentUpdateError) return json({ error: sentUpdateError.message }, 500);

    return json({ invitation: sent, emailSent: true, error: null });
  } catch (err) {
    return json({ error: String(err) }, 500);
  }
});
