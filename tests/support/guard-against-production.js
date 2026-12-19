/**
 * Shared by every place a test builds a service-role Supabase client
 * (tests/e2e/helpers.js's adminTestClient, tests/integration/helpers.js's
 * adminClient). Both bypass RLS and can create/delete real rows -- exactly
 * what must never happen against the production learner database by
 * accident (docs/DEPLOYMENT.md Step 6).
 *
 * A local URL (127.0.0.1/localhost, the Supabase CLI's `supabase start`)
 * is always allowed, no opt-in needed -- that's the normal, safe default
 * this whole test suite is written against. Anything else -- staging or
 * production alike, since both are indistinguishable `https://<ref>.
 * supabase.co` URLs -- requires an explicit, conscious opt-in, because the
 * realistic accident this guards against is a stale or mis-copied
 * .env.test.local pointing somewhere nobody intended for this run, not a
 * typo in a hostname this check could pattern-match away.
 */
export function assertNotProduction(url) {
  const isLocal = /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/i.test(url);
  if (isLocal) return;

  if (process.env.ALLOW_REMOTE_TEST_DB !== "1") {
    throw new Error(
      `Refusing to build a privileged (service-role) test client against a non-local ` +
        `Supabase URL (${url}) without ALLOW_REMOTE_TEST_DB=1 set explicitly.\n` +
        `This exists so a stale or mis-copied .env.test.local can never silently run ` +
        `destructive test setup/teardown against a remote project -- staging or production -- ` +
        `by accident. Set ALLOW_REMOTE_TEST_DB=1 only in a shell you are about to run the ` +
        `suite from, and only once you have personally verified SUPABASE_URL in ` +
        `.env.test.local points at the disposable staging project, never production. ` +
        `See docs/DEPLOYMENT.md Step 6.`
    );
  }

  // Defense in depth: even with the opt-in set, refuse outright if this
  // exact URL has been recorded as the production project. This is
  // optional (most local/CI setups will never set SUPABASE_PRODUCTION_URL
  // at all) but catches the specific case where the opt-in itself was
  // carried over from a legitimate staging run along with a URL that,
  // this time, is wrong.
  const productionUrl = process.env.SUPABASE_PRODUCTION_URL;
  if (productionUrl && normalize(url) === normalize(productionUrl)) {
    throw new Error(
      `Refusing to build a privileged test client: SUPABASE_URL (${url}) matches ` +
        `SUPABASE_PRODUCTION_URL. This is the production project -- destructive tests never ` +
        `run here, regardless of ALLOW_REMOTE_TEST_DB.`
    );
  }
}

function normalize(url) {
  return url.trim().replace(/\/+$/, "").toLowerCase();
}
