# Security

This document describes the actual authorization model implemented, and the actual test results
that verify it. Nothing here is aspirational -- claims below are backed by the tests named.

## Threat model

DeutschTogether handles no payments and stores no highly sensitive data (no SSNs, no financial
data, no health records). The data that matters is: account credentials (handled entirely by
Supabase Auth, never touched by application code), and learners' private study data (mistakes,
writing, self-assessments, custom vocabulary) and group membership, which must stay isolated
between unrelated users and partially isolated even between group-mates (see "What group-mates
can and cannot see" below).

## Authentication

Supabase Auth (GoTrue) issues JWTs on signup/login. The frontend never sees or stores a password;
`supabase-js` handles the auth flow and persists only the session token in local storage. There is
no custom session or password-handling code in this app.

## Authorization: Row Level Security is the real enforcement point

Every table has RLS enabled (`alter table ... enable row level security` in every migration). The
Next.js frontend holds only the `anon` key, which has no special privilege -- every single query
it makes is evaluated against the signed-in user's JWT by Postgres itself. UI-level route guards
(`src/hooks/use-require-auth.js`) exist purely for UX (don't flash a dashboard at a signed-out
visitor); they are not a security boundary and nothing security-relevant depends on them.

Policy patterns (see docs/DATABASE.md for the full entity map):

- **Owner-scoped data** (preferences, progress, attempts, flashcards, mistake logs, custom
  vocabulary, feedback, notifications): every policy checks `user_id = auth.uid()` (or
  `OR is_admin()` for admin visibility). A user cannot read, insert, update, or delete another
  user's rows -- verified directly (see Test results below).
- **Published-content tables** (courses/modules/lessons/exercises/resources): any authenticated
  user may `SELECT` where `status = 'published'` (or `'planned'`, so the roadmap is visible before
  content exists); `draft` rows are admin-only. All writes are admin-only.
- **Group data**: gated through `is_group_member(group_id)` / `is_group_owner(group_id)`,
  `SECURITY DEFINER` functions (`supabase/migrations/00006_groups.sql`) so that a policy on
  `group_members` never queries `group_members` from inside its own policy, which would recurse
  infinitely or be rejected by Postgres.
- **Invitations**: `group_invitations` has **no SELECT policy reachable by token holders at all**.
  If it did, a user who merely guessed or brute-forced a token value could enumerate every group's
  metadata via a raw `select * from group_invitations where token = '...'`. Instead, the only way
  to act on a token is through two `SECURITY DEFINER` RPCs
  (`supabase/migrations/00009_invitation_rpc.sql`): `get_invitation_preview(token)` (returns only
  the group name + inviter name, nothing else) and `accept_group_invitation(token)` /
  `decline_group_invitation(token)`. Tokens are generated server-side as 24 random bytes
  (`gen_random_bytes(24)`, URL-safe base64), making them infeasible to guess.

## Admin authorization: no self-service path

`user_roles` is a table separate from `profiles` specifically so this can't happen:

- Ordinary users have **no INSERT or UPDATE policy at all** on `user_roles`. A direct
  `upsert({user_id: self, role: "admin"})` is rejected by RLS regardless of the key used by the
  caller's client.
- The only way to grant or revoke admin is `promote_to_admin(target_user)` /
  `demote_admin(target_user)`, `SECURITY DEFINER` RPCs that check `is_admin()` on the **caller**
  before doing anything. A non-admin calling either RPC gets an error and nothing changes.
- The very first admin account in a new environment must be granted directly with the
  `service_role` key (see docs/DEPLOYMENT.md) -- there is deliberately no bootstrapping path that
  a learner-facing client could reach.

AGENTS.md rule 3 ("Never add a self-service path to admin") codifies this for future changes.

## What group-mates can and cannot see

Joining a study group exposes: the member's display name/avatar, their RSVP status and attendance
for that group's sessions, and anything they explicitly choose to post as shared prep material.
It does **not** expose: their private mistake log, their flashcard/vocabulary data, their exercise
attempts, their assessment scores, or `session_feedback` rows written by other members -- each
member's post-session feedback is visible only to themselves (and admins), even though all members
share the same session, verified by test (see below).

## Findings from the beta-readiness audit (2026-12-19) and fixes applied

A full audit against disposable local accounts (never against any hosted/production instance)
found and fixed the following real defects. Each has a regression test so it cannot silently
regress:

1. **`user_blocks` had no enforcement.** `blockUser()` wrote a row but nothing ever read it --
   a blocked user could still be invited into a new shared group by the person who blocked them.
   Fixed in `supabase/migrations/00013_enforce_user_blocks.sql`: `accept_group_invitation()` now
   raises if a block exists in either direction between the invitee and inviter. Covered by a new
   case in `tests/integration/rls.test.js`.
2. **Missing admin-only route guard.** `/admin`'s page component never called
   `useRequireAuth({ adminOnly: true })` -- only the generic "signed in" layout guard applied, so a
   non-admin who navigated directly to `/admin` saw the admin shell UI (though every privileged
   write and the `get_admin_usage_metrics()` RPC itself still enforced `is_admin()` at the database
   layer -- this was a defense-in-depth gap, not a data breach). Fixed in
   `src/app/(app)/admin/page.js`; covered by `tests/e2e/admin.spec.js`.
3. **Assessment-attempt race condition.** `startOrResumeAttempt` did a check-then-insert with no
   unique constraint backing it, so two near-simultaneous calls (a double click, two open tabs, or
   React Strict Mode's dev-only double effect) could both insert an `in_progress` attempt row --
   confirmed live via `psql` showing exactly this duplicate pattern. This could corrupt a learner's
   own progress view (one graded row + one permanently orphaned blank row) and could crash the
   assessments page outright on a later visit. Not a cross-user authorization issue -- both rows
   belonged to the same user -- but a real data-integrity bug. Fixed with a partial unique index
   (`supabase/migrations/00014_assessment_attempt_race.sql`) plus a Postgres-error-code-23505 retry
   in `src/lib/queries/assessments.js`, mirroring the existing pattern in `planner.js`. Covered by
   `tests/integration/assessment-attempt-race.test.js` and discovered originally by
   `tests/e2e/assessments.spec.js`.
4. **Data export silently dropped a user's own custom vocabulary.** `exportUserData` queried every
   table with `.eq("user_id", userId)`, but `vocabulary`'s ownership column is `owner_id` -- the
   query returned nothing for that table and the error was swallowed. This is a data-completeness
   bug in the user's own data-export right, not a cross-user leak, but it meant "export your data"
   did not actually export all of it. Fixed in `src/lib/queries/account.js`; covered by the new
   `tests/integration/data-export.test.js`.
5. **Account-deletion redirect race.** After deleting an account, a React state race sent the user
   to `/login` instead of `/` (the deletion itself always succeeded). Fixed with a hard navigation
   in `src/app/(app)/settings/page.js`. Verified end-to-end, including attempting to log back in
   with the deleted account's credentials afterward and confirming it is rejected
   (`tests/e2e/settings-account.spec.js`).
6. **The `delete-account` Edge Function had never been verified running.** It was implemented and
   documented as done, but a direct `curl` against the local Edge Runtime returned
   `404 Function not found` -- the runtime simply had not loaded it (Edge Runtime does not
   hot-reload a function it has not served before; it needs `supabase stop && supabase start`).
   This was a local-environment/operational gap, not a code defect, but it meant account deletion
   had never actually been exercised end-to-end before this audit. Verified working now (401 on an
   unauthenticated call, 200 and real deletion on an authenticated one) via
   `tests/e2e/settings-account.spec.js`.
7. **`customVocabularySchema.article` rejected the normal "no article" case** (verbs/adjectives,
   whose form default is `""`, not `undefined`) -- every such vocabulary submission failed client
   validation. Fixed in `src/lib/validation/schemas.js`; covered by `tests/unit/schemas.test.js`.
8. **`inviteMemberSchema` existed but was never applied** to the group-invite form -- raw,
   unvalidated input reached `createInvitation`. Fixed in `src/app/(app)/groups/page.js`.

**PWA caching reviewed:** `public/sw.js` does not cache any cross-origin (Supabase) request or any
request outside the static app shell (`/_next/static/`, `/icons/`, navigation HTML). Since the app
is a fully client-rendered static export, the cached HTML contains no embedded personal data.
Confirmed correct; no change needed.

**Credential/secret scan:** grepped `src/` and `supabase/` for `service_role`, `SERVICE_ROLE`,
`sk-`, `AIza`, and `-----BEGIN` patterns -- none found outside the gitignored `.env*` files. No
change needed.

**Vestigial schema noted, not changed:** `study_plans` (migration `00004_progress.sql`) has full
RLS but is never read or written by any application code -- `learner_preferences` plus the lazy
`daily_assignments` generator in `planner.js` fully cover "individual learning plan" instead. Left
as-is per the standing instruction to preserve existing architecture and avoid unnecessary changes;
flagged here so a future cleanup pass knows it is intentionally dead, not forgotten.

## Known limitations (accepted for this MVP; see docs/ROADMAP.md)

- **Client-side exercise grading**: `exercises.correct_answer` is sent to the browser as part of
  the lesson payload and graded in `src/lib/grading.js`. A learner who opens the network tab can
  read answer keys before answering. This is an accepted trade-off for a free, non-commercial,
  low-stakes learning app -- nothing here is a certification or a graded course. The documented
  fix, if this ever matters, is to move grading into an Edge Function that only returns
  correct/incorrect, never the answer key itself.
- **`delete-account` rate limiting is in-memory and resets on cold start.** Acceptable at this
  app's target scale (2-100 users); a higher-traffic deployment should back it with a persistent
  store.
- **No server-side input sanitization beyond Postgres constraints + Zod on the client.** Zod
  (`src/lib/validation/schemas.js`) validates all form input before it reaches Supabase; Postgres
  CHECK constraints and column types are the actual backstop if that's ever bypassed (e.g. a
  modified client). There is no SQL injection surface because every query goes through
  `supabase-js`'s parameterized query builder -- no raw SQL string concatenation exists anywhere
  in the app.
- **No production secrets are committed.** `.env.local` and `.env.test.local` are both
  gitignored; only `.env.example` and `.env.test.example` (containing Supabase's well-known local
  demo keys, which work solely against `127.0.0.1` and are not secret) are tracked.

## Test results (actually run, not claimed)

**Unit + integration suite** (`npx vitest run`, run after `npx supabase db reset` against a local
Supabase instance, per AGENTS.md rule 5): uses two independent learner accounts and one account
promoted to admin for every cross-user authorization case, exactly as the brief requires. Last run
(2026-12-19):

```
Test Files  7 passed (7)
     Tests  40 passed (40)
```

(7 files: `grading`, `planner`, `srs`, `schemas`, `rls`, `data-export`, `assessment-attempt-race`.)

The authorization-specific cases in `tests/integration/rls.test.js`, all passing:

1. Signup auto-creates a profile and default preferences (trigger-based, no client write needed).
2. A learner cannot read another unrelated learner's profile.
3. `learner_preferences` rows are isolated between users.
4. `mistake_logs` rows are isolated between users.
5. A user cannot insert a `mistake_logs` row with someone else's `user_id` (spoofing rejected).
6. `exercise_attempts` are isolated between users.
7. A draft course is hidden from a learner but visible to an admin.
8. An ordinary user cannot grant themselves admin, by direct table write **or** by calling
   `promote_to_admin` on themselves -- both rejected.
9. An existing admin can promote (and demote) another user via the RPC.
10. The full private-invitation flow: user B cannot see the group before accepting, can preview
    and accept via token-based RPCs only, and group membership (and visibility of each other's
    profile) follows acceptance.
11. `session_feedback` stays private to its author even though both users share the same group and
    session.
12. A blocked relationship cannot re-invite each other into a new group (added this audit).

Real bugs found and fixed by this exact suite before they shipped (documented in docs/DATABASE.md's
migration history): a group-creation RLS ordering bug and a Postgres 15/18 encoding incompatibility
in token generation (`00011`/`00012`, found before this audit segment), the `user_blocks`
enforcement gap (`00013`) and the assessment-attempt race condition (`00014`, found this audit
segment). This is the intended value of the test suite -- per AGENTS.md rule 5, a red RLS test is
treated as a blocker, never as a reason to loosen a policy.

**End-to-end browser suite** (`npm run test:e2e`, which now runs through a cross-process lock
wrapper, `scripts/run-e2e.mjs`, so two invocations can never corrupt each other by sharing one dev
server -- see docs/TESTING.md): 26/26 passing on both `chromium-desktop` and `mobile-viewport`
after a fresh `db reset`, as of the last run (2026-12-19), across 8 spec files including two
genuine two-browser-context, two-account tests: `tests/e2e/group-invite.spec.js` (create a group,
invite a second user by email, accept in an independent browser context, confirm mutual visibility,
then schedule a partner session and have both accounts RSVP independently, verified server-side)
and `tests/e2e/admin.spec.js` (confirms a non-admin is redirected away from `/admin`, then
promotes a user to admin out-of-band via a service-role test client and confirms admin-only
actions work). `tests/e2e/settings-account.spec.js` additionally verifies account deletion is
real by attempting to log back in with the deleted account's credentials afterward and confirming
rejection, not just that the UI navigated away.

**Dependency audit**: `npm audit` reports 0 vulnerabilities as of the last run (2026-12-19).

## What was not done (do not infer otherwise)

No penetration test, fuzzing, or third-party security audit has been performed. No production
Supabase project exists yet, so nothing above has been verified against a real hosted deployment
-- only against a local Supabase instance (`npx supabase start`). Before any real deployment, rerun
the full test suite against the target project and re-verify the admin bootstrap step manually.
