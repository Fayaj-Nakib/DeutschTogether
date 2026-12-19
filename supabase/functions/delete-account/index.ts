// Privileged backend operation: a user cannot delete their own auth.users
// row with the anon key (by design -- that would let a stolen session
// token destroy an account). This Edge Function verifies the caller's own
// JWT, then uses the service_role key -- which lives only in this
// function's server-side environment, never in frontend code -- to delete
// the account. Every table in supabase/migrations references
// profiles.id / auth.users.id with ON DELETE CASCADE, so deleting the
// auth user removes all of that learner's data in one step (the data
// export function below should be used *before* calling this).
//
// Basic in-memory rate limiting: best-effort only. It resets whenever this
// function's instance recycles (Edge Functions are stateless/ephemeral),
// which is an accepted limitation at this app's scale (PRD: 2-100 users).
// For a larger deployment, back this with Supabase's Postgres or a KV
// store instead.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 3;
const attempts = new Map<string, number[]>();

// Supabase now injects both the modern publishable/secret keys
// (SUPABASE_PUBLISHABLE_KEYS / SUPABASE_SECRET_KEYS, JSON dictionaries --
// see supabase.com/docs/guides/functions/secrets) and the legacy
// SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY into every Edge Function's
// environment. The legacy names are flagged as legacy on that same page,
// with no guaranteed removal date confirmed there -- but relying only on
// them, as this function previously did, means a future project (or a
// future change to this one) that stops getting the legacy names breaks
// account deletion outright, with `createClient(url, undefined)` failing
// deep inside supabase-js instead of with a clear error at the top of
// this function. Prefer the modern key, fall back to the legacy one, and
// fail loudly and clearly if neither is present -- this changes nothing
// about *how* the caller is authenticated (see callerClient below), only
// how this function obtains the keys it needs to do that.
function readKey(jsonDictVar: string, legacyVar: string): string {
  const dict = Deno.env.get(jsonDictVar);
  if (dict) {
    try {
      const parsed = JSON.parse(dict);
      if (typeof parsed?.default === "string" && parsed.default) {
        return parsed.default;
      }
    } catch {
      // Malformed JSON in the platform-injected variable -- fall through
      // to the legacy variable rather than silently continuing with a bad key.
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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const ip = req.headers.get("x-forwarded-for") ?? "unknown";
  if (isRateLimited(`delete-account:${ip}`)) {
    return new Response(JSON.stringify({ error: "Too many requests. Try again in a minute." }), {
      status: 429,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Missing Authorization header" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await req.json().catch(() => ({}));
    if (body.confirm !== "DELETE") {
      return new Response(JSON.stringify({ error: 'Send {"confirm":"DELETE"} to confirm this irreversible action.' }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Verify the caller's own identity using THEIR token against the
    // publishable (anon) key -- same strong-authentication model as
    // before; only the key *lookup* changed, not what's being checked.
    const callerClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      getPublishableKey(),
      { global: { headers: { Authorization: authHeader } } }
    );
    const { data: userData, error: userError } = await callerClient.auth.getUser();
    if (userError || !userData?.user) {
      return new Response(JSON.stringify({ error: "Invalid session" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, getSecretKey());
    const { error: deleteError } = await admin.auth.admin.deleteUser(userData.user.id);
    if (deleteError) {
      return new Response(JSON.stringify({ error: deleteError.message }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ success: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
