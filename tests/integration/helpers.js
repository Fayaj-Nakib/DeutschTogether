import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import path from "node:path";
import { assertNotProduction } from "../support/guard-against-production.js";

config({ path: path.resolve(process.cwd(), ".env.test.local") });

export const SUPABASE_URL = process.env.SUPABASE_URL || "http://127.0.0.1:54321";
export const ANON_KEY = process.env.SUPABASE_ANON_KEY;
export const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

export function hasTestCredentials() {
  return Boolean(ANON_KEY && SERVICE_ROLE_KEY);
}

/**
 * Service-role client: bypasses RLS. Test setup/teardown only, never
 * shipped to the app. Can target a remote project (e.g. disposable
 * staging, per docs/DEPLOYMENT.md Step 6) only with an explicit opt-in --
 * see assertNotProduction.
 */
export function adminClient() {
  assertNotProduction(SUPABASE_URL);
  return createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** A fresh anon-key client, independent session per call -- simulates one real user's browser. */
export function anonClient() {
  return createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

let counter = 0;

/** Creates and confirms a throwaway test user, returns a signed-in client for them. */
export async function createSignedInUser(admin, { displayName } = {}) {
  counter += 1;
  // `counter` resets to 0 per vitest worker/module, and multiple
  // integration test files run in parallel, each in its own worker -- so
  // `Date.now()-counter` alone can collide across workers that happen to
  // call this in the same millisecond with the same counter value
  // (confirmed: an intermittent `beta_invitations_email_key` duplicate-key
  // error surfaced exactly this way once enough test files existed).
  // crypto.randomUUID() makes a same-process, same-millisecond,
  // same-counter collision practically impossible, without needing any
  // cross-worker coordination.
  const email = `rls-test-${Date.now()}-${counter}-${crypto.randomUUID()}@example.test`;
  const password = "Test-password-123!";

  // Private beta gate (00015_beta_invitations.sql): handle_new_user() now
  // rejects any auth.users insert whose email isn't on the allow-list, so
  // every test account -- created here via the service-role Admin API,
  // same auth.users insert path as a real signup -- needs an invitation
  // first, exactly as a real learner would.
  const { error: inviteError } = await admin.from("beta_invitations").insert({ email });
  if (inviteError) throw inviteError;

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: displayName || `Test User ${counter}` },
  });
  if (createError) throw createError;

  const client = anonClient();
  const { error: signInError } = await client.auth.signInWithPassword({ email, password });
  if (signInError) throw signInError;

  return { client, userId: created.user.id, email };
}

export async function deleteUser(admin, userId) {
  await admin.auth.admin.deleteUser(userId);
}
