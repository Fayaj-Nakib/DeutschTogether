# Security

**23 December 2026 release status:** current curriculum counts, verification results and
deployment instructions are in [the current release procedure](./RELEASE_READINESS_2026-12-23.md). Dated counts and transition
rehearsals below are historical; 00041/00044 are not the current recovery entry point.

Current recovery authorization: `apply_curriculum_transition`, `add_foundations_unit0`,
`reconcile_a1_curriculum` and `apply_a1_pedagogy_updates` deny EXECUTE to anon, authenticated
and service_role. The recommended two functions are SECURITY INVOKER with a fixed search path;
only an authorized SQL operator runs them. New preference/content columns inherit the existing
owner/admin RLS and grants. The release review's snapshots are session-temporary tables with
ON COMMIT DROP; no learner data is printed or exposed through the Data API. Its locked
before/after comparison rejects learner/auth/config changes before the separate commit step.

The final static-build E2E run also corrected premature lesson-save feedback: the exercise
runner now awaits the queued attempt/evidence/retention writes before showing success or
advancing. Duplicate clicks are guarded while saving; failures remain visible and retryable.
The historical timing-only diagnosis below does not cover this newly reproduced navigation race.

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

## Deployment-compatibility audit (2026-12-19, hosted-project pass)

The user created the actual hosted Supabase project for this app (Sydney region) and connected it
to GitHub for automatic migration/function deployment on push to `main`. This section documents
what changed as a direct result of that -- nothing here touches RLS policies themselves; it's
entirely about the layer *below* RLS.

**Finding: Data-API grants are no longer automatic on a project this new.** RLS is "the real
enforcement point" (above) for *which rows* a role can see or change, but Postgres checks a
coarser gate first -- a plain table-level GRANT -- before RLS policies are ever consulted at all.
Every table in `00001`-`00015` was written and has only ever been tested against Supabase's old
default, where every new table automatically got `select/insert/update/delete` granted to
`anon`/`authenticated`/`service_role`. Verified against Supabase's own changelog
(`supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically`):
that automatic grant stopped applying to new projects on 2026-05-30 and to all projects on
2026-10-30 -- both dates before this project's hosted Supabase project was created. Left
unaddressed, every single query from this app would have failed with "permission denied for
table ...", regardless of how correct the RLS policies already are.

**Fix:** `supabase/migrations/00016_explicit_api_grants.sql` grants exactly what each table's
existing RLS policies already permit, scoped per role -- not a blanket restore of the old
automatic behavior (which would re-expose every *future* table too, with no review). `anon` gets
nothing anywhere: every page that touches app data requires a signed-in session, confirmed by
checking that no route outside the auth pages calls `.from(...)` at all. `authenticated` gets
exactly the verbs each table's policies allow -- which is full CRUD for most tables, but
deliberately less for a few found during this audit: `user_roles` (SELECT only -- all writes go
through `promote_to_admin()`/`demote_admin()`), `reports` (no DELETE -- no delete policy exists),
`user_feedback` (SELECT + INSERT only -- no update/delete policy exists), and `beta_invitations`
(nothing at all -- every policy is admin-only and the app only ever reaches it through
`SECURITY DEFINER` RPCs). `service_role` gets full access to every table, matching Supabase's own
recommended pattern for that already-fully-trusted, RLS-bypassing role. Five `SECURITY DEFINER`
functions called from inside RLS policies or directly via `.rpc()`
(`is_admin`, `is_group_member`, `is_group_owner`, `promote_to_admin`, `demote_admin`) also gained
an explicit `grant execute ... to authenticated`, on the same reasoning: Supabase's separate
function-EXECUTE default (unaffected by the May 2026 change, per the same research) almost
certainly already covered them, but that specific assumption about *this* hosted project's
defaults cannot be tested locally or against the hosted project itself (out of scope for this
pass), so it is made explicit rather than trusted.

**How this was actually verified**, since the constraints for this pass ruled out testing against
the real hosted project directly: the local database's own legacy default grants would mask any
difference this migration makes (confirmed -- querying `information_schema.role_table_grants`
locally after the migration showed every role already had every privilege on every table, from
`supabase start`'s own bootstrap, independent of this migration). To get a real signal, the
legacy grants were stripped locally (`revoke all privileges on all tables in schema public from
anon, authenticated, service_role, public;` plus the equivalent for function `execute`), then only
the explicit grants that exist across every migration file (`00009`, `00010`, `00015`, `00016`)
were replayed by hand -- i.e. the local database was made to look exactly like what the new
hosted-project default produces. Both full suites were run again against that state: **52/52
unit+integration, 34/34 E2E, all still passing**, including every admin, group-invite, assessment,
flashcard, and account-deletion flow. The local database was reset back to normal immediately
afterward; this was a one-time verification step, not a change to how local development works.

**`supabase/config.toml`** gained a `[functions.delete-account]` section. Per Supabase's GitHub
integration docs, automatic deployment on push to `main` applies new migrations and "Edge
Functions declared in your config file ... under `functions.<slug>`" -- a function with no section
here would simply be skipped by that automatic path (the manual `supabase functions deploy
delete-account` in docs/DEPLOYMENT.md Step 3 was never affected, since it names the function
directly). `verify_jwt = true` is the platform default, written out explicitly because it's
correct for this function for a specific, checked reason: `deleteAccount()` in
`src/lib/queries/account.js` always sends the caller's own real session access token, which
satisfies both the platform's JWT check and the function's own internal `auth.getUser()`
re-check.

**`supabase/seed.sql`** gained an idempotency guard (see docs/DEPLOYMENT.md Step 2) so that a
second, unintended run can never duplicate the entire curriculum -- a real gap, since only
`languages`/`cefr_levels` had a natural key to put `on conflict` on; the course, its 16 modules,
and every lesson/exercise/vocabulary/resource/assessment row did not. Verified by hand: running
`seed.sql` twice against the same local database left `courses`/`modules`/`lessons`/`exercises`/
`vocabulary` row counts unchanged on the second run.

**AGENTS.md rule 2 extended**: a new table now needs an explicit Data-API grant in the same
migration that creates it, the same way it already needs an explicit RLS policy -- see AGENTS.md.

## Final pre-launch hardening pass (2026-12-19, after the custom-domain deploy)

The app is now live at `https://deutsch.fayajnakib.com` with all 16 migrations applied, all 34
tables RLS-enabled, curriculum imported, and the first real learner signed in (per the user).
This pass covered everything below, entirely against the local Supabase instance -- nothing here
was tested against, or changes, the hosted project directly.

**Finding: function EXECUTE privileges had the same "new project, new default" exposure as table
grants did (00016), via a separate Postgres mechanism.** Postgres's own vanilla default grants
`EXECUTE` on any newly created function to the `PUBLIC` pseudo-role (literally every role,
including `anon`) unless explicitly revoked -- independent of, and unaffected by, the May/October
2026 Data-API table-grant change `00016` addressed. Supabase's own project bootstrap is documented
to revoke this and grant `EXECUTE` to `anon`/`authenticated`/`service_role` explicitly, which has
almost certainly made every function in this app work correctly all along without any explicit
grant -- but that specific assumption about the hosted project's current defaults cannot be
verified against it directly under this pass's constraints, the same reasoning `00016` already
used for table grants. **Fix:** `supabase/migrations/00018_function_execute_hardening.sql`
explicitly revokes `EXECUTE` from `public`/`anon` and re-grants it to `authenticated` on all 12
callable application functions, and deliberately grants nothing to any role on the two
trigger-only functions (`set_updated_at()`, `handle_new_user()`) -- confirmed, not assumed, that a
trigger fires independent of the triggering role's `EXECUTE` grant on the trigger function
(Postgres invokes a trigger function internally, not as an ACL-checked call), and the full test
suite below (which exercises both signup and every `updated_at` column) passing after this
migration is itself direct evidence of that, not just the semantic argument. The re-grants to
`authenticated` are deliberately redundant with the explicit grants `00009`/`00010`/`00015`/`00016`
already made (`REVOKE ... FROM PUBLIC` never touches a grant already made to a specific named
role), so this file changes nothing those migrations already set up correctly -- it exists so one
file is a complete, standalone statement of exactly who can call what.

**Finding: `decline_group_invitation()` had none of `accept_group_invitation()`'s defensive
checks**, despite acting on the same token and the same table. Reviewed point-by-point rather than
copying every check over:

- **Authentication** (`auth.uid() is null`) and **expiry** (`expires_at < now()`): missing, added
  in `supabase/migrations/00017_decline_invitation_parity.sql`, matching `accept()`'s posture.
- **Blocked-user enforcement**: reviewed and *deliberately not added*. `accept()` blocks a blocked
  relationship from completing (joining a group together again); `decline()` only ever closes an
  invitation out and never creates any new relationship or contact. Requiring an unblock before a
  blocked person can even decline a stale invitation would leave it stuck pending indefinitely for
  them with no security upside -- this asymmetry is intentional, not an oversight, and is recorded
  as such in the migration's own comments.
- Two new regression tests in `tests/integration/rls.test.js` close a previously **zero** test
  coverage gap for this RPC (confirmed by grep before writing them).

**A genuine, previously-untested, pre-existing bug found while writing the expiry regression
test**, in code that shipped with `00009_invitation_rpc.sql` and has been live since: both
`accept_group_invitation()` and (the newly-matching) `decline_group_invitation()` contained

```sql
if inv.expires_at < now() then
  update public.group_invitations set status = 'expired' where id = inv.id;
  raise exception 'invitation has expired';
end if;
```

which looks like it lazily marks a stale invitation `'expired'` before rejecting the attempt. It
never actually did: an uncaught exception inside a PL/pgSQL function aborts the *entire* enclosing
transaction, which for a single Supabase RPC call is the whole call -- every write made during that
call, including the `update` that ran immediately before the `raise`, gets rolled back with it.
The row's `status` column was always left `'pending'`; only the rejection itself ever had any
effect. **This is not a security hole** -- expired invitations were, and still are, correctly
rejected on every attempt, because `expires_at < now()` is re-checked live each call rather than
trusting the stored status -- but it is a real data-accuracy bug: `src/app/(app)/groups/page.js`
counts `status === "pending"` invitations for the group owner's own UI, so a stale invitation
stayed counted as "pending" forever. There is no way to make a write durably commit from inside a
function that then raises an uncaught exception, short of an autonomous transaction
(dblink/pg_background) this project does not take on for one status flip. **Fix:**
`supabase/migrations/00019_invitation_expiry_persistence.sql` moves the lazy-expire write into
`get_invitation_preview()` -- the one invitation RPC that never raises, and that the real UI flow
(`AcceptInvite` in `groups/page.js`) always calls first, before either the accept or decline button
is even clickable -- so the write actually commits as part of that call's normal completion.
`accept()`/`decline()` keep their own live `expires_at` check (the actual security-relevant
rejection) and simply no longer attempt the no-op persist themselves.

**A second bug found and fixed while verifying the above, by direct testing against the local
database rather than by inspection alone:** the first version of `00019` raised
`ERROR: column reference "status" is ambiguous` on every call -- `get_invitation_preview`'s own
`RETURNS TABLE(... status text ...)` output column shares a name with `group_invitations.status`,
and PL/pgSQL puts a `RETURNS TABLE` function's output columns in scope as identifiers for the rest
of the function body, so the new `UPDATE ... WHERE status = 'pending'` line was genuinely ambiguous
between the two. Confirmed directly via `psql` against the local database (not assumed from
reading the code), then fixed by aliasing the table and qualifying every column in that statement
(`update ... gi set status = ... where gi.token = ... and gi.status = ... and gi.expires_at ...`).
Re-verified directly afterward: a normal, non-expired preview call still returns the full row, and
forcing an invitation's `expires_at` into the past and calling preview again now actually persists
`status = 'expired'` in the table. This is the kind of bug a syntax-only read of the SQL would not
have caught -- it only surfaced by actually executing it -- which is why every change in this pass
was run, not just reasoned about, before being counted as done.

**`delete-account` Edge Function updated for modern Supabase key environment variables.** Supabase
now injects both the modern `SUPABASE_PUBLISHABLE_KEYS`/`SUPABASE_SECRET_KEYS` (JSON dictionaries)
and the legacy `SUPABASE_ANON_KEY`/`SUPABASE_SERVICE_ROLE_KEY` into every Edge Function's
environment; the legacy names are flagged "legacy" on Supabase's own current docs with no
confirmed removal date. The function previously read only the legacy names via
`Deno.env.get(...)!`, a TypeScript non-null assertion that does nothing at runtime -- if either
variable were ever actually absent, `createClient(url, undefined)` would fail with a confusing
error deep inside `supabase-js` rather than a clear one. Fixed with a `readKey()` helper that tries
the modern JSON-dict variable first, falls back to the legacy one, and throws a clear, explicit
error if neither resolves. Only the key *lookup* changed -- the authentication logic itself
(verify the caller's own JWT via `callerClient.auth.getUser()` before using the secret-key client)
is untouched. Verified end-to-end against the local stack after a `supabase stop && supabase
start` (Edge Runtime does not hot-reload a function it has already served): both the data-export
and account-deletion cases in `tests/e2e/settings-account.spec.js` pass.

**Landing page overclaimed curriculum completeness.** `src/app/page.js`'s hero copy read
"Structured A1-B2 lessons," which implies finished content across all four CEFR levels this app's
roadmap spans. Actual state (per `docs/CURRICULUM.md`): 6 published A1 weeks, 10 planned A1 weeks
shown as a visible "coming soon" roadmap, and A2/B1/B2 existing only as empty `cefr_levels`
scaffolding rows with no courses, modules, or lessons under them at all. Fixed to state the real
numbers ("Six published A1 lessons today, with ten more on the roadmap"), matching the framing
`docs/CURRICULUM.md` and the feature-card copy two lines below it already used correctly.

**Re-confirmed, not re-litigated: signup confirmation, admin authorization, and password
recovery.** All three were read in full this pass and found already correct, with no changes
needed: `src/app/signup/page.js` correctly distinguishes GoTrue's three post-signup response
shapes (confirmations-disabled immediate login, the anti-enumeration fake-success response for an
existing confirmed email, and the real new-unconfirmed-account case) and maps the beta-rejection
trigger error to a specific UI message; `promote_to_admin`/`demote_admin` (module 5 of
docs/LEARNING_GUIDE.md) still have no self-service path and self-check `is_admin()` on the caller;
`src/app/reset-password/page.js` still correctly races `getSession()` against the
`PASSWORD_RECOVERY` auth event with a timeout fallback, and forces a fresh sign-in after a
successful reset.

**New:** `docs/ACCEPTANCE_TESTING.md` -- a by-hand checklist covering every significant application
module (signup/confirmation, password recovery, onboarding, lessons, vocabulary, groups and both
invitation outcomes, practice sessions, assessments, progress, resources, settings
export/delete, and admin), safe to run against the real hosted project with disposable test
accounts, for use before and after any change that touches auth, RLS, or a user-facing flow going
forward. It is a superset of section E's smaller smoke test in docs/DEPLOYMENT_CHECKLIST.md, which
stays as the minimal "did the deploy work" check.

## Beginner Learning Experience / mastery milestone (2026-12-20)

Hosted-beta usability testing surfaced a real authorization gap, not just UX issues: lesson
completion previously trusted whatever the client sent. `markLessonProgress` let any authenticated
client upsert `lesson_progress` with `status: 'completed'` and any `score` it liked, for any lesson
it had enrolled in, with nothing server-side recomputing or validating either value from the
learner's actual answers.

**Fix:** `supabase/migrations/00030_lesson_mastery_system.sql` introduces a new pattern for this
codebase -- a GUC-gated trigger combined with the existing `SECURITY DEFINER` convention
(`is_admin()`, `promote_to_admin()`, etc.):

- `block_direct_lesson_completion()`, a `BEFORE INSERT OR UPDATE` trigger on `lesson_progress`,
  rejects any write setting `status = 'completed'` unless the current transaction has set the
  transaction-local setting `app.trusted_lesson_completion = 'true'`. A normal client upsert (e.g.
  marking a lesson `in_progress` on open) never sets this, so it can never reach `'completed'`.
- `complete_lesson(p_lesson_id uuid)`, a `SECURITY DEFINER` RPC, is the only code path that calls
  `perform set_config('app.trusted_lesson_completion', 'true', true)` -- scoped to its own
  transaction (`is_local = true`, the third argument) -- immediately before its own write, inside
  the same function call. It always operates on `auth.uid()` (the caller's own session), never a
  client-supplied user id, and recomputes required-activity completion and the objective score
  itself from the caller's own `exercise_attempts` rows -- the client cannot pass in a score at all.
  `revoke execute ... from public, anon; grant execute ... to authenticated;` follows the same
  pattern `00018_function_execute_hardening.sql` already established.
- This migration only adds columns to existing tables (`lessons.mastery_threshold`,
  `lesson_progress.objective_score/required_total/required_completed/is_mastered`) and one new
  function -- no new table, so AGENTS.md rule 2's "new table needs an explicit Data-API grant" does
  not apply here; the function-EXECUTE grant above is the rule 2 obligation that does apply, and is
  satisfied directly in the same migration.

Covered by `tests/integration/lesson-mastery.test.js`: 79%/80%/100% objective-score outcomes
against `is_mastered`, that a retry/refresh never moves `completed_at` backward, that a direct
client `UPDATE`/`UPSERT` attempting `status = 'completed'` is rejected by the trigger (the
`exercise_attempts`-grading-metadata and roleplay-translation migrations in this same milestone,
`00025`-`00029`, only add columns/backfill existing rows and create no new callable function, so
they needed no new grant beyond what AGENTS.md rule 2 already requires).

**Accessibility finding (not fixed in this pass, reported here instead):** `tests/e2e/accessibility.spec.js`,
added this milestone to cover the reworked exercise-runner RadioGroup and the new German-keyboard
controls, ran axe-core (`@axe-core/playwright`) against the lesson exercise screen and the new
lesson-results view. It found pre-existing, app-wide `color-contrast` violations unrelated to this
milestone's own changes: the default `Button` component's primary-variant text-on-background ratio
(2.4:1, needs 4.5:1), its outline-variant text when dimmed by the "not yet reached" exercise
styling (3.41:1), and the `sonner` toast library's default success-toast green-on-mint text
(4.25:1, just under 4.5:1). These predate this milestone (the dimming pattern and default button
theme both existed before this pass) and are a design-system-wide color-token issue, not something
this pass's own component changes introduced -- fixing them is out of scope here (risk of
unintended visual-design regressions elsewhere in the app) and is recorded as a follow-up instead
of being silently patched or masked by skipping the scan. The new accessibility tests disable only
the `color-contrast` rule (`.disableRules(["color-contrast"])`), with every other WCAG 2 A/AA rule
category still enforced and passing against both screens.

**Updated test totals after this milestone** (local `npx supabase db reset` with all 30 migrations
applied, then full suites run): unit + integration, `npx vitest run` -- 12 test files, 82 tests,
all passing (up from the 9 files/54 tests recorded above; the increase is `grading.test.js`'s
expanded cases plus three new files: `exercise-runner.test.js`, `german-char-keys.test.js`,
`lesson-mastery.test.js`). End-to-end, `npx playwright test --project=chromium-desktop` -- 23
tests across 11 spec files, all passing (up from 34 across 8 files on `chromium-desktop` **and**
`mobile-viewport` combined in the prior pass; this count is `chromium-desktop` only -- see
docs/TESTING.md for running both projects).

## Comprehensive-overhaul brief: mastery correctness, display consistency, invitation email (2026-12-20)

A new brief, responding to real behavior on the now-live hosted deployment, reported two confirmed
production bugs. Both are fixed in this pass; this section records what was actually found and
changed, not just what was intended.

**Bug 1 -- "the owner scored 53% on a lesson, but Progress displayed the lesson as completed."**
`lesson_progress.status` becomes `'completed'` once every required (non-`explanation`) activity has
been *attempted* -- it was never meant to mean "passed"; only `is_mastered` (gated on
`objective_score >= lessons.mastery_threshold * 100`, see the mastery milestone above) means that.
Four independent places conflated the two:

- `src/app/(app)/progress/page.js`: the lesson-history badge rendered raw `status` with the
  success-colored `"default"` variant whenever it equalled `"completed"`, regardless of
  `is_mastered`.
- `src/app/(app)/learn/page.js`'s `LessonRow`: the row icon was conditioned on raw `status`
  separately from the "Mastered" badge's own (correct) `is_mastered` check, so an unmastered-but-
  attempted lesson showed a success icon with no "needs practice" indication at all.
- `src/lib/queries/dashboard.js`: the "Lessons completed" stat counted `status === 'completed'`
  rows, so a 53%-scored lesson counted toward it exactly like a mastered one.
- **The most serious of the four:** `src/lib/planner.js`'s `findNextLesson()` built its
  "already done" set from `status === 'completed'`, not `is_mastered` -- meaning the daily planner
  would hand out the *next* lesson to a learner who scored 53% on this one, silently skipping the
  remediation the mastery system exists to enforce. This was a progression-integrity bug, not only
  a display one.

**Fix:** a single new pure module, `src/lib/lesson-status.js`, exports `getLessonDisplayStatus()`
(one of `not_started | in_progress | needs_practice | mastered`, deriving `needs_practice` from
`status === 'completed' && !is_mastered`) as the one source of truth; every surface above now calls
it instead of re-deriving its own notion of "done." `findNextLesson()` now filters on
`is_mastered = true`. `loadDashboardData()` now returns both `masteredLessonsCount` (renamed from
the old `completedLessonsCount`) and a separate `attemptedLessonsCount`. Covered by
`tests/unit/lesson-status.test.js` (6 cases, including the 53% scenario by name) and the new
`tests/integration/progress-consistency.test.js`, which calls the real `loadDashboardData()` and
`ensureDailyAssignment()` functions the UI uses -- not a re-derivation of their logic -- and proves
a 53%-scored lesson is excluded from "mastered," still returned by the planner (not advanced past),
and that mastering it on retry both unlocks the next lesson and increments the mastered count.

**Bug 2 -- client-supplied exercise scores were trusted at the persistence layer.** The mastery
milestone's `complete_lesson()` (00030) already recomputes the *lesson's* objective score and
`is_mastered` itself from the caller's own `exercise_attempts` rows, rather than trusting a
client-supplied lesson score -- but it still trusted each individual *attempt's* own
`is_correct`/`score` columns, which `exercise_attempts: owner rw ... for all using (...) with check
(user_id = auth.uid())` (00004) lets the owning client INSERT **and UPDATE** freely. A learner could
submit (or later patch) an attempt with a forged `is_correct: true, score: 100` regardless of what
they actually answered, and `complete_lesson()` would aggregate that forged value into a real
mastery result.

**Fix:** `supabase/migrations/00031_server_side_exercise_grading.sql` adds
`grade_exercise_attempt()`, a `BEFORE INSERT OR UPDATE` trigger on `exercise_attempts` that
recomputes `is_correct`/`score` itself from the exercise's own stored `correct_answer`/`content`
for every auto-gradable type (`multiple_choice`, `fill_blank`, `sentence_order`,
`reading_comprehension`, `listening_comprehension`), using the same normalization/comparison logic
as `src/lib/grading.js`'s `gradeExercise()` (ported to PL/pgSQL, not reimplemented differently) --
overwriting whatever the client sent, on both INSERT and a later UPDATE of the same row. Subjective
types (`writing_prompt`/`speaking_prompt`) keep the client-reported score (self/partner assessment
is not auto-gradable) but normalize `graded_by` and clamp the score into `[0, points]`; every other
type forces `is_correct = null, graded_by = 'completion'`. No new EXECUTE grant is needed (trigger-
only function, same convention as `block_direct_lesson_completion()`). The migration also re-grades
every pre-existing auto-gradable attempt (a no-op `UPDATE ... SET is_correct = is_correct`, since
`exercise_attempts` has no `updated_at` to touch) and recomputes every existing `lesson_progress`
row from that corrected data, using `complete_lesson()`'s own aggregation logic inside a
`set_config('app.trusted_lesson_completion', 'true', true)` block -- an additive, data-preserving
correction of historical records, not a destructive rewrite, and `completed_at` is deliberately left
untouched (this is a correction, not a new completion event). Covered by the rewritten
`tests/integration/lesson-mastery.test.js`, which now drives its fixture through a 100-question
`reading_comprehension` exercise so 79%/80%/100% mastery outcomes come from genuinely
correct/incorrect answer mixes, and adds two new cases proving a forged `is_correct`/`score` is
overwritten on both INSERT and a later UPDATE.

**Bug 3 (brief section 20) -- the admin "Send invitation" button never sent anything.**
`inviteToBeta()` / `invite_to_beta()` (00015) only ever inserted a `beta_invitations` allow-list
row; the button's own label claimed an email was sent, when the admin had to share the signup link
out of band themselves.

**Fix:** a new Edge Function, `supabase/functions/send-beta-invitation`, is now the admin UI's
invite action. It authorizes the allow-list row (same table, same admin-only RLS posture) and then
genuinely attempts delivery through Supabase Auth's own `inviteUserByEmail` -- reusing whatever SMTP
provider is configured for this project's auth emails already (docs/DEPLOYMENT.md Step 1b), so no
new third-party account or credential was created or is needed. Verified locally end-to-end against
the real local Supabase stack (migrations applied, Edge Functions served, Mailpit as the local mail
catcher): `tests/integration/send-beta-invitation.test.js` confirms a sent invitation is actually
captured as a real email by Mailpit (not just a allow-list row), that a non-admin and an
unauthenticated caller are both rejected, that an already-registered email is refused with no email
attempted, and that an invalid email is rejected before the allow-list is touched. New columns on
`beta_invitations` (`00032_invitation_email_tracking.sql`: `email_status`, `email_sent_at`,
`email_error`, `email_attempts`, `last_email_attempt_at`) record the real delivery outcome,
independent of the existing `status` column -- which still only means "an `auth.users` account
exists," and now can flip to `'accepted'` at *send* time rather than only when a learner completes
self-service signup, since `inviteUserByEmail` creates the account immediately (unconfirmed) and
`handle_new_user()` (00015) enforces the same beta gate on it either way. The admin UI
(`src/app/(app)/admin/page.js`) now shows the real email status and error per invitation, and a
"Copy signup link" fallback that works regardless of delivery outcome -- a provider-level send
failure still authorizes the learner (so the fallback is always usable) but is never reported as a
success. No credentials were created, stored, or requested for this fix; delivery in production
still depends on the SMTP provider setup docs/DEPLOYMENT.md Step 1b already called a prerequisite.

**Updated test totals after this pass** (local `npx supabase db reset` with all 32 migrations
applied, then full suites run): unit + integration, `npx vitest run` -- 15 test files, 99 tests, all
passing (up from 12 files/82 tests recorded above; the increase is `lesson-mastery.test.js`'s
rewritten/expanded cases plus three new files: `lesson-status.test.js`,
`progress-consistency.test.js`, `send-beta-invitation.test.js`). `npm run build` (static export)
succeeds. End-to-end Playwright and the full acceptance checklist were not re-run this pass (see
"What was not done" below).

## Phase 1 follow-up: invitation correctness, sticky mastery, assessment isolation, lint (2026-12-20)

Six concrete follow-up items raised after the pass above shipped, found by re-reading the new
invitation and mastery code with the specific question "does this actually do what its own comment
claims?" rather than assuming the prior pass's own tests were exhaustive.

**The invitation `note` field was leaking into the learner's `display_name`.** `send-beta-invitation`
passed `data: note ? { display_name: note } : undefined` to `inviteUserByEmail` -- `note` is the
admin's own free-text record about *why* they're inviting someone (stored only in
`beta_invitations.note`), never text the learner wrote about themselves, but `handle_new_user()`
(00015) reads `raw_user_meta_data->>'display_name'` as if it were. **Fix:** the `data` argument is
removed entirely, so `handle_new_user()` falls back to its own documented default
(`split_part(new.email, '@', 1)`). A regression assertion in
`tests/integration/send-beta-invitation.test.js` now checks the created profile's `display_name`
against the email's local part, not the note text.

**`beta_invitations.status` conflated "an account exists" with "the learner confirmed it."** `status`
flips to `'accepted'` the instant `inviteUserByEmail` creates the `auth.users` row, before the
learner has clicked anything -- the actual confirmation signal is `auth.users.email_confirmed_at`,
which the exposed API schemas (`public`, `graphql_public`) don't surface directly. **Fix:**
`00033_invitation_confirmation_visibility.sql` drops and recreates `list_beta_invitations()` (a
`create or replace` can't add a return column) with a new `account_confirmed boolean`, computed via
a `security definer` left join against `auth.users` -- the same escape hatch `handle_new_user()`
already relies on, verified locally beforehand with a throwaway `psql` function before committing to
the design. The admin UI (`src/app/(app)/admin/page.js`) now shows `"invited, unconfirmed"` instead
of a bare `"accepted"` that looked identical for a confirmed and an unconfirmed account.

**Resending to an unconfirmed invited account was broken two ways.** (1) The app's own
`status === "accepted"` pre-check rejected *all* resends to an already-created account, even
genuinely unconfirmed ones -- but `inviteUserByEmail` itself already supports resending to an
unconfirmed account (confirmed empirically against the local GoTrue instance: same user id, no
error; only a *confirmed* account fails, with `code: "email_exists"`). (2) The allow-list upsert
unconditionally wrote `status: "pending"` on every call, which would have silently downgraded an
already-`'accepted'` row back to `'pending'` on a simple resend click. **Fix:** the pre-check is
removed in favor of trusting `inviteUserByEmail`'s own response (matched against
`/already.*registered|email_exists/i` for an honest "already has a confirmed account" message only
when that's actually true), and the upsert only sets `status = 'pending'` when there was no prior row
or the prior row was `'revoked'`. The admin UI's "Resend"/"Retry" and "Copy signup link" controls,
which previously kept keying off raw `status`, now key off `account_confirmed` instead. Covered by a
new test in `tests/integration/send-beta-invitation.test.js` that resends after the real 30s cooldown
and confirms `status` stays `'accepted'` (not reverted) and `email_attempts` increments.

**A learner who re-opened an already-mastered lesson and scored worse could lose mastery.**
`complete_lesson()`'s `on conflict ... do update set is_mastered = excluded.is_mastered` recomputed
`is_mastered` from the *latest* attempt on every call with no floor, directly punishing a learner for
revisiting a lesson (the comprehensive brief's own explicit requirement). `required_completed`/
`status` were checked and are *not* at risk the same way -- `required_completed` counts all-time
distinct attempted exercises, so it can only grow. **Fix:**
`00034_sticky_mastery_on_review.sql` makes `is_mastered` monotonic
(`excluded.is_mastered or public.lesson_progress.is_mastered`) and floors `score`/`objective_score`
at their previous value once mastery was reached, so the "Mastered" badge can never show next to a
score that contradicts it; pre-mastery behavior (the tested 79%->80%->100% progression) is unchanged.
Covered by a new case in `tests/integration/lesson-mastery.test.js` against a dedicated second
lesson+exercise fixture: masters at 100%, then a 0%-scoring review attempt is submitted, and both the
RPC's return value and the persisted row still show `is_mastered: true` and the original 100% score.

**"Assessment-attempt isolation" had a test whose name promised more than its body checked.**
`tests/integration/rls.test.js` had a test literally titled "isolates exercise_attempts and
assessment_answers between users" that only ever inserted into and queried `exercise_attempts` --
`assessment_attempts`/`assessment_answers` were never touched, so their RLS policies (00007) had no
real regression coverage despite the test's name. **Fix:** the misleading test is renamed to match
what it actually covers, and a new test exercises the real tables end-to-end: Learner B cannot read
Learner A's `assessment_attempts` or `assessment_answers` rows, cannot insert an attempt row claiming
to be A's, and cannot attach an answer to A's attempt even without naming themselves anywhere in that
row (proving the ownership check walks through the parent attempt, not just the row's own columns).

**Outstanding ESLint errors.** `npx eslint .` had 20 errors across both `react/no-unescaped-entities`
(raw `'`/`"` in JSX text, trivially escaped) and the newer React Compiler-related
`react-hooks/set-state-in-effect` / `react-hooks/use-memo` rules (see
`node_modules/eslint-plugin-react-hooks`'s README -- this project's Next.js ships the React Compiler
lint rule set at error level, not just `exhaustive-deps`). Fixed by moving each flagged synchronous
`setState` call inside the effect's own async IIFE (the rule only flags a setState call that's a
*direct* statement of the effect body, not one nested inside a function literal called from it), and
by converting two "derive local form state from an async-loaded prop" effects
(`src/app/(app)/settings/page.js`, `src/app/onboarding/page.js`) to React's own documented
render-time "adjust state when a prop changes" pattern instead of an effect, which the rule treats as
correct and which also avoids an extra render pass. One `@next/next/no-location-assign-relative-
destination` warning in `settings/page.js` is a deliberate, already-documented workaround for a real
account-deletion race (see the comment at that line) and is suppressed with an inline disable rather
than reverted. `npx eslint .` is now clean (0 errors, 0 warnings).

**Intermittent E2E failures, root-caused rather than re-diagnosed.** A prior pass had already traced
occasional ~30s Playwright timeouts (always in code paths this project never touched that session) to
Docker containers losing their `(healthy)` status under load, and worked around it with a manual
container restart. This pass went one step further and read `docker logs supabase_vector_<project>`
during a failing run: the local analytics stack's Vector log-shipper was crash-looping roughly every
60 seconds the entire time the stack was up --
`vector::sources::docker_logs: Listing currently running containers failed ... ConnectionRefused` --
because it's configured with `DOCKER_HOST=http://host.docker.internal:2375`, which needs Docker
Desktop's TCP daemon socket exposed, off by default and never turned on here. Nothing in the app or
test suite reads this stack's output (only Supabase Studio's own log viewer does), so a documented
`[analytics]\nenabled = false` was added to `supabase/config.toml` to stop starting it at all, rather
than leaving a known-broken background process crash-looping on every local run indefinitely.
Verified with a full `npx supabase stop && npx supabase start` (confirmed `supabase_vector_*` and
`supabase_analytics_*` no longer start, every remaining container reports `(healthy)`), then the full
`npx vitest run` (unaffected, 102/102) and a re-run of exactly the specs/projects that had shown
timeouts before the fix -- `lesson-completion.spec.js`, `assessments.spec.js`, and `admin.spec.js`
(the one left unresolved by the prior pass) across both `chromium-desktop` and `mobile-viewport` --
12/12 passing, no timeouts, in a single run with no retries needed.

**Test totals after this pass:** `npx vitest run` -- 15 files, 102 tests, all passing (101 after the
sticky-mastery regression test was added, 102 after the assessment-isolation test). `npm run build`
(static export) still succeeds. End-to-end: `auth-onboarding.spec.js`, `settings-account.spec.js`,
`assessments.spec.js` and `lesson-completion.spec.js` were first re-run against the refactored pages
to confirm the lint-driven effect changes didn't alter observable behavior (17/20 passed; the 3
failures were the pre-existing timeout flakiness just described, not a regression from the effect
changes -- the same `assessments.spec.js` case passed on `chromium-desktop` and only failed on
`mobile-viewport` in that run, which a logic bug from the refactor could not produce). After the
analytics-stack fix above, `lesson-completion.spec.js`, `assessments.spec.js` and `admin.spec.js` were
re-run clean (12/12, both projects, no retries) as confirmation.

## Competency framework: Phase C of the educational redesign (2026-12-20)

Per the governing instruction to redesign the educational system first (`docs/EDUCATIONAL_ARCHITECTURE.md`)
and only then its software consequences, this pass added the additive schema Phase C called for --
`00035_competency_framework.sql` and `00036_retention_and_curriculum_versioning.sql` -- without
touching the existing per-lesson mastery system (`complete_lesson()`, `lesson_progress`) at all; it
is a second, additive progress axis existing and new content can be tagged into over time (Phase D).

**New tables and their RLS shape:**

- `competencies` (the 27-item CEFR A1 map), `competency_prerequisites`, `exercise_competencies`:
  reference/tagging data -- authenticated-readable, admin-write-only, same pattern as
  `languages`/`cefr_levels`/`courses`.
- `competency_evidence`: an append-only ledger of typed performances (`objective`, `self_assessed`,
  `partner_assessed`, `professionally_assessed`). A CHECK constraint ties each evidence_type to who
  is allowed to have produced it (e.g. `partner_assessed` requires `assessed_by <> user_id`), enforced
  at the data layer, not just in application logic. No UPDATE policy exists at all, for anyone,
  including the row's own subject; only an admin can DELETE one (for genuine corrections). Direct
  client INSERT is restricted by RLS to exactly `self_assessed` (by its own subject) and
  `partner_assessed` (by a verified co-participant of the named `practice_sessions` row, never the
  subject) -- `objective` and `professionally_assessed` evidence can only be produced via the
  SECURITY DEFINER functions below, which enforce the same rules server-side.
- `competency_progress`: fully derived, like `lesson_progress`'s mastery fields but with **no**
  direct-write path at all, admin included -- mirrors `user_roles`'s existing zero-insert/update/
  delete-policy pattern. The only writer is `recompute_competency_progress()` /
  `recompute_competency_progress_for()`, both SECURITY DEFINER.

**The central design requirement this exists to satisfy** (an explicit instruction from this pass):
self-assessment must never be treated as equivalent to independently verified proficiency.
`recompute_competency_progress()`'s status ladder enforces this structurally, not just by
convention: `not_started` -> `practiced` (any evidence exists, including arbitrarily much
self-assessed evidence alone) -> `demonstrated` (requires **two or more** independent
objective/partner/professional successes -- self-assessed evidence is excluded from this count
entirely, at any quantity) -> `verified` (requires at least one professionally-assessed success).
A learner cannot self-assess their way past `practiced`, by construction.

**Retention scheduling extended beyond vocabulary** (`00036`): `flashcards.vocabulary_id` is now
nullable and a new nullable `competency_id` column was added, with a CHECK constraint requiring
exactly one of the two to be set -- the same SM-2 scheduler and review UI can now schedule a
competency/grammar-pattern review alongside a vocabulary word, per
`docs/EDUCATIONAL_ARCHITECTURE.md` Section 7's "extend SM-2 beyond single words."

**Curriculum versioning** (`00036`): `courses` gained `version` and `superseded_by` columns, so a
new pedagogical design can be added as a new course row rather than edited in place -- existing
enrollments/lesson_progress keep pointing at the old version's lessons, untouched. No migration of
existing enrollments between versions happens automatically or is part of this pass.

**Testing**: `tests/integration/competency-framework.test.js` (new, 12 tests) specifically exercises
the self-assessment-cannot-reach-`demonstrated` guarantee (a loop of 5 successful self-assessments
stays at `practiced`), the objective-evidence derivation function (`sync_objective_evidence`), the
partner-assessment integrity checks (rejects self-as-partner and a non-co-participant), the
professional-assessment admin gate (denied for a non-admin, via a real promoted test account, not
the service-role test helper, which would trivially bypass RLS and not actually exercise the
policy), full user-to-user RLS isolation on both new tables, the append-only/no-direct-write
guarantees (including that even an app-admin cannot write `competency_progress` directly), and the
`flashcards` subject CHECK constraint (exactly one of vocabulary/competency, never both or
neither). Full suite after this pass: `npx vitest run` -- 16 files, **114/114** passing (102 before
this pass). `npx eslint .` -- 0 errors, 0 warnings. `npx supabase db reset` applies both new
migrations and the 27 seeded competency rows cleanly.

**What this pass does not include**: no exercise in the existing weeks 1-16 content has actually
been tagged to a competency yet (`exercise_competencies` has zero real rows outside this pass's own
test fixtures) -- that tagging, plus authoring the net-new content (pronunciation, information-gap/
jigsaw partner tasks, the new "Free time" unit) `docs/A1_SYLLABUS.md` calls for, is Phase D, not yet
started. Nothing in this pass has been run against the hosted project; everything above was
verified only against the local Supabase stack, per this repo's standing constraint against
modifying remote Supabase data without approval.

## Competency evidence wiring + a real bug found while wiring it (2026-12-20)

Phase E's first slice: the `/learn` page's actual submission path (`src/app/(app)/learn/page.js`'s
`handleComplete`, via `src/lib/queries/curriculum.js`) now feeds every exercise attempt into the
competency evidence ledger added in `00035_competency_framework.sql`, not just the database RPCs in
isolation. `getLessonDetail()` now embeds each exercise's `exercise_competencies` tags;
`recordAttempt()` returns the inserted row; a new `syncCompetencyEvidenceForAttempt()` calls
`sync_objective_evidence` for auto-graded exercises and `record_self_assessment` (one call per
tagged competency, `succeeded` = every rubric criterion met) for writing/speaking prompts that were
actually rubric-scored. It never throws into the completion flow -- a tagging gap or a transient RPC
failure here must not block recording the attempt or completing the lesson, which have already
succeeded by the time this runs.

**Real bug found while writing the integration test for this wiring** (not reported by the user; my
own test, `tests/integration/competency-evidence-wiring.test.js`, caught it before any UI exposure):
`recompute_competency_progress()` counted only *successful* evidence toward the `'practiced'` status,
for every evidence type including `self_assessed`. A learner who honestly self-assessed a weak
attempt (most rubric criteria unmet) or whose tagged exercise got a wrong answer never left
`'not_started'`, even though they had genuinely attempted and been assessed on that competency --
contradicting `docs/EDUCATIONAL_ARCHITECTURE.md` Section 6 and `00035`'s own comment, which both
define `'practiced'` as "some evidence exists," not "some successful evidence exists."
`00037_practiced_status_counts_any_evidence.sql` fixes this: `'practiced'` now requires only that
*any* evidence row exists, successful or not; `'demonstrated'` (two or more independent successes)
and `'verified'` (a professional success) are unchanged and still require success specifically --
the self-assessment ceiling from the "Competency framework" section above is untouched by this fix.

**Testing**: `tests/integration/competency-evidence-wiring.test.js` (new, 4 tests) exercises the
real query-layer functions (not a re-derivation) end to end: the lesson-detail query actually embeds
competency tags, two correct auto-graded submissions reach `'demonstrated'`, three fully-met
self-assessments reach (and stay at) `'practiced'`, and a partially-met self-assessment is recorded
as a non-success yet still correctly reaches `'practiced'` (the bug above, confirmed fixed). Full
suite after this pass: `npx vitest run` -- 17 files, **118/118** passing (114 before this pass).
`npx eslint .` -- clean. `npm run build` succeeds. Nothing applied to the hosted project.

## Genuinely independent evidence (2026-12-20)

User instruction, not a self-found bug: "independent evidence" must mean genuinely different,
meaningful demonstrations, not repeated submissions of the identical exercise. Before this fix,
`recompute_competency_progress()`/`_for()` counted *evidence rows*, not distinct *sources*: a
learner who retried the same multiple-choice exercise twice and got it right both times produced
two `competency_evidence` rows and reached `'demonstrated'` (the two-or-more-independent-successes
threshold) without ever doing anything different. That is not independent evidence by any
reasonable reading of the term, and it defeats the point of requiring multiple demonstrations.

`00038_genuinely_independent_evidence.sql` fixes this:
- `competency_evidence` gains a nullable `exercise_id` column (backfilled from the linked
  `exercise_attempts` row for existing objective evidence), so independence can be judged by
  *which exercise* produced the evidence, not just how many rows exist.
- `recompute_competency_progress()`/`_for()` now count `count(distinct exercise_id)` for
  successful `objective` evidence and `count(distinct practice_session_id)` for successful
  `partner_assessed` evidence, and sum those (plus `professionally_assessed`, which already only
  needs one) for the `'demonstrated'`/`'verified'` threshold. Retrying the same exercise, or being
  assessed twice in the same practice session, no longer inflates the count. The plain
  `*_evidence_count` display columns (total submissions, for the learner's own information) are
  unchanged -- only the status-ladder threshold now requires distinctness.
- `sync_objective_evidence()` populates the new `exercise_id` column on every insert going forward.

**Testing**: both `tests/integration/competency-framework.test.js` and
`tests/integration/competency-evidence-wiring.test.js` were updated to add a second, genuinely
distinct tagged exercise fixture and assert the corrected behavior -- two attempts at the *same*
exercise now correctly stay at `'practiced'`, and a *second distinct* exercise is required to reach
`'demonstrated'`. (Before this fix those tests had asserted the old, incorrect behavior; they were
wrong in the same way the code was.) `npx supabase db reset` -- clean. Full suite: `npx vitest run`
-- 17 files, **119/119** passing. `npx eslint .` -- clean. `npm run build` -- succeeds, exit 0.
Nothing applied to the hosted project.

## Net-new content: repair strategies and free-time/likes-dislikes (2026-12-20)

Priority #1 of the latest redesign instruction: author the genuinely missing material, not just
retag existing material as if tagging made it adequate. Phase D's original audit (see "Competency
framework" above) had found exactly one competency, SI9 ("express and ask about likes/dislikes"),
with literally zero existing content to retag. Separately, direct inspection of `seed.sql`'s
week 1 found that SI7 ("use basic repair strategies") had been *tagged* onto week 1's exercises by
the Phase D bulk re-tagging pass, but no exercise anywhere actually taught the phrases -- they
existed only in SI7's own competency description. Tagging without teaching is exactly the failure
mode priority #2 warns about ("do not assume that competency tagging alone makes the old content
suitable"), and this confirms it happened at least once already in this course's own history.

Both gaps are now closed with real, original lesson content in `supabase/seed.sql`:

- **A second lesson under week 1's existing module**, "Wenn man etwas nicht versteht" (9
  exercises): teaches "Wie bitte?", "Können Sie/Kannst du das bitte wiederholen?", "Ich verstehe
  das nicht", "Können Sie das bitte buchstabieren?", "Langsamer, bitte" and "Noch einmal, bitte" --
  teach/demonstrate explanations, a flashcard set, three guided-practice exercises, a genuine
  minimal-pair pronunciation drill (ich-Laut vs. ach-Laut, reusing the `listening_comprehension`
  type and its existing browser-TTS `SpeakButton` wiring -- `ttsLang`/`transcript`, just authored
  as a single target word with a two-option discrimination question instead of a comprehension
  passage), an independent-practice listening exercise, and a self-assessed speaking roleplay whose
  rubric explicitly checks for genuine repair-phrase use, not just any utterance.
- **A new module, week_number 17, "Free time, hobbies and preferences"** (12 exercises): the first
  genuinely new unit this course has ever had, not a split or rewrite of an existing week. Teaches
  "mögen" (a real conjugating verb) vs. the invariable "gern"/"lieber"/"am liebsten" adverb chain
  and "Lieblings-" compounds, with teach/demonstrate content, guided practice, a second
  pronunciation drill (the "schon"/"schön" ö-vs-o minimal pair), reading and listening
  comprehension, a self-assessed writing prompt, a self-assessed speaking roleplay, and a genuine
  two-role **information-gap partner task** ("Der Wochenplan"): each partner's half of a weekly
  schedule is deliberately missing different days, so the task only works if the two partners
  actually ask each other in German -- it cannot be completed by one person reading both halves.
  `content.instructions` embeds both partners' cards as plain text with explicit "cover the other
  one" framing, since the existing `SpeakingPrompt` UI component renders only `instructions` and
  `modelDialogue`; `content.taskType`/`partnerA`/`partnerB`/`sharedGoal` are also stored as
  structured JSON for a future split-view partner UI (priority #6, not yet built) to read directly
  instead of re-parsing text.
- `exercise_competencies`'s Phase D bulk-tagging block (`tmp_week_competency`) was extended with
  `(17, 'SI9'), (17, 'W2'), (17, 'L4'), (17, 'R3')`, so week 17's exercises are tagged by the same
  mode-matching mechanism as weeks 1-16, with no special-casing. Verified: SI9 went from 0 tagged
  exercises to 9, with a genuine primary (`is_primary = true`) speaking_prompt match; SI7 (already
  tagged, now actually taught) sits at 21 tagged exercises across both of week 1's lessons.

**Honest scope limits, not yet done**: the pronunciation strand has exactly two exercises (one per
new lesson), not the systematic interleaved coverage docs/A1_SYLLABUS.md Section 3 calls for across
all sound pairs and all weeks. The information-gap task's two-role separation is honor-system (both
cards are in the same `instructions` text block, with instructions to cover one half), not
UI-enforced -- a real split-view, each-partner-sees-only-their-own-role delivery depends on the
partner-assessment UI in priority #6, which has not been built yet. `courses.title`
("A1 Foundations - 16-Week Plan") and `description` were deliberately left unchanged when week 17
was added, rather than mechanically renumbering 11 other weeks' `week_number` to make room for it
in sequence -- that renumbering would touch every subsequent week's lookup in this 2000+ line file
for a purely cosmetic ordering preference, at real risk of breaking an existing week's content by
mistake, for no educational benefit (`modules.week_number` has been documented as a plain sequence
number since `00036`, not a literal calendar week, specifically so this kind of addition does not
require renumbering). The title/description mismatch is accepted as a known, visible inconsistency
rather than silently glossed over.

**Testing**: `npx supabase db reset` -- clean. Direct query confirms both new lessons' exercise
counts (9 and 12) and that every one of the 27 competencies, including SI9, now has at least one
tagged exercise. Full suite: `npx vitest run` -- 119/119 passing (unchanged; this was a seed-data
and content change, not a schema or query-layer change, so no new assertions were needed for it to
be covered by the existing RLS/wiring tests, which already exercise `exercise_competencies` and
`competency_progress` generically). `npx eslint .` -- clean. `npm run build` -- succeeds. Nothing
applied to the hosted project.

## Partner-assessment UI (2026-12-20)

Phase 6 of the redesign brief: `record_partner_assessment()` (00035) and its authorization rules
(assessor != subject, both must be real `session_participants` of the named practice session) have
been fully tested at the database layer since that migration, but no UI ever called it -- it was a
backend capability with no front door. This closes that gap on the groups page
(`src/app/(app)/groups/page.js`): a past practice session now shows an "Assess a partner" action
alongside the existing "Leave feedback" one, offered only when at least one other participant
actually RSVP'd "going" to that specific session -- the UI never offers an action the database
would reject anyway, since it mirrors the RPC's own `session_participants` check.

The dialog (`PartnerAssessmentDialog`) has the learner pick which fellow participant they are
assessing, which spoken competency (`getSpeakingCompetencies()`, scoped to
`spoken_interaction`/`spoken_production` -- what a partner can actually observe directly in a
shared session, unlike reading/writing/listening, which this app already grades or self-assesses
elsewhere), shows that competency's own CEFR can-do `description` inline as the rubric being judged
against (an existing, pre-written criterion, not an invented one), a yes/not-yet toggle, and an
optional notes field. Submission calls `record_partner_assessment()` via a new
`recordPartnerAssessment()` wrapper in `src/lib/queries/competencies.js`.

**Honest scope limit, as originally shipped (now closed, see the update below)**: the notes field
was write-only from the UI's perspective -- `competency_evidence.notes` was stored and the subject's
own RLS policy already let them `select` it (owner-or-admin select, unchanged from 00035), but no
screen displayed "notes a partner left about you." The dialog's original copy said "stored with this
assessment," not "visible to [x]," specifically so it did not claim a delivery path that did not
exist yet. Authorization and privacy were enforced entirely by the existing, already-tested RPC and
RLS -- this UI added no new authorization logic, only a front end for logic that was already correct.

**Testing (as originally shipped)**: `tests/integration/partner-assessment-wiring.test.js` (3 tests)
exercises the real query-layer functions end to end against a genuine two-user practice session (two
real test users, a real `study_groups`/`practice_sessions`/`session_participants` setup, not a
mock): `getSpeakingCompetencies` returns only the two spoken modes with a non-empty rubric
description on every row; `recordPartnerAssessment` records real `partner_assessed` evidence and
updates the subject's `competency_progress`; assessing someone who is not a participant of that
session is rejected, same as the raw RPC already was. Full suite after this pass: `npx vitest run`
-- 18 files, **122/122** passing. `npx eslint .` -- clean. `npm run build` -- succeeds. Nothing
applied to the hosted project.

**Update (2026-12-20, later the same day): the notes-are-write-only gap above is now closed.** A new
`getPartnerFeedback(supabase, userId)` (`src/lib/queries/competencies.js`) reads
`competency_evidence` for `evidence_type = 'partner_assessed'` rows where the caller is the subject,
and the progress page (`src/app/(app)/progress/page.js`) now renders them as a "Feedback from study
partners" card -- competency, outcome, who left it (resolved via
`profiles!assessed_by(display_name)`), and the note itself. This is a pure read against RLS that
already permitted it (the subject's existing owner-or-admin select policy on `competency_evidence`,
unchanged since 00035) and against the existing "group-mates can select" profiles policy (00006) to
resolve the assessor's display name -- no RLS or grant change was needed for either. The groups-page
dialog's notes-field label was updated from "stored with this assessment" to "visible to them on
their Progress page," since that claim is now true.

**Testing (this update)**: two new tests in `tests/integration/partner-assessment-wiring.test.js`
(5 total now): `getPartnerFeedback` returns the subject's own recorded partner assessment with the
correct `succeeded`/`notes`/assessor display name; calling it with someone else's user id as the
subject filter returns nothing, because RLS still scopes every row to `auth.uid()` regardless of
what argument the query function is given -- the function adds no authorization of its own to
bypass. Full suite after this update: `npx vitest run` -- 19 files, **126/126** passing. `npx
eslint .` -- clean. `npm run build` -- succeeds. Nothing applied
to the hosted project.

## Competency flashcards: extending retention past vocabulary (2026-12-20)

Phase 5 of the redesign brief: the SM-2 scheduler (`src/lib/srs.js`, `flashcards`/`flashcard_reviews`)
was generalised to competency items back in `00036_retention_and_curriculum_versioning.sql`
(`flashcards.competency_id`, nullable `vocabulary_id`, a CHECK requiring exactly one of the two), but
nothing in the app actually used that column -- the schema supported it, the UI did not. This closes
that gap end to end.

**Generation**: a new `scheduleCompetencyReview(supabase, userId, progressRows)` in
`src/lib/queries/competencies.js` takes the `competency_progress` row(s) a learn-page completion just
produced and upserts a `flashcards` row (`competency_id` set, `vocabulary_id` null) for any competency
that has just reached `'demonstrated'` or `'verified'` -- never for `'practiced'`, so a competency only
enters the review queue once it has genuinely independent evidence (00038's bar: two independent
successes, or one professionally-assessed one), not after a single pass. It mirrors
`addVocabularyToFlashcards`' existing upsert exactly (`onConflict: "user_id,competency_id",
ignoreDuplicates: true`, using the unique constraint 00036 already added), so calling it again later --
e.g. when the same competency goes on to reach `'verified'` -- is a no-op rather than a duplicate card.

To make this possible, `syncCompetencyEvidenceForAttempt` (`src/lib/queries/curriculum.js`) now
*returns* the `competency_progress` row(s) the underlying RPCs (`sync_objective_evidence`,
`record_self_assessment`) already compute and return, instead of discarding them. `src/app/(app)/
learn/page.js`'s `handleComplete` passes that straight into `scheduleCompetencyReview` right after the
existing evidence-sync call -- no new RPC, no new authorization logic: the status ladder itself is
still entirely owned by the SECURITY DEFINER functions in `00035`, as before.

**Review surface**: `loadDueFlashcards` (`src/lib/queries/vocabulary.js`) now also selects the
`competencies(id, code, mode, title, description)` relation alongside the existing `vocabulary(*)`
one. `src/app/(app)/practice/page.js` branches on which relation is populated: a competency card shows
its title and mode badge face-down, then its own CEFR can-do `description` as the "try it again from
memory" prompt face-up, instead of a German word and its translation. `reviewFlashcard` needed no
change at all -- it only ever reads/writes the SM-2 columns (`repetitions`, `ease_factor`,
`interval_days`, `due_at`), which are identical for either kind of card.

**Testing**: `tests/integration/competency-flashcard-wiring.test.js` (new, 2 tests) exercises the real
query-layer functions against a genuine local learner: confirms no flashcard is created while a
competency is merely `'practiced'`; confirms one *is* created, with `vocabulary_id` null and an
already-due `due_at`, the instant a second, distinct exercise makes it `'demonstrated'`; confirms
calling `scheduleCompetencyReview` again does not create a duplicate row; confirms the real
`loadDueFlashcards()` the practice page calls surfaces it with `competencies` populated and
`vocabulary` null; confirms the real `reviewFlashcard()` the practice page calls reschedules it like
any other card. Full suite after this pass: `npx vitest run` -- 19 files, **124/124** passing. `npx
eslint .` -- clean (two `react/no-unescaped-entities` errors in the new practice-page copy were fixed
before this run, not left for a later pass). `npm run build` -- succeeds. Nothing applied to the
hosted project.

## The daily planner now considers competency evidence, not just lesson_progress (2026-12-20)

Phase 4/7 of the redesign brief: `lesson_progress.is_mastered` had been the daily planner's
(`src/lib/planner.js`) *only* signal for what to assign next -- an explicit regression risk the
brief calls out: "the existing `lesson_progress` model must no longer act as the primary
educational authority wherever it conflicts with competency-based progression." Concretely, a
learner could have already demonstrated a competency through independent evidence recorded
somewhere else entirely (a different lesson's exercises, or a partner assessment), and the planner
would still hand them the lesson that teaches it, as if nothing had happened -- "unnecessary
repetition of demonstrated competencies," which Phase 7 explicitly asks the planner to avoid.

**What changed**: a new `lessonsAlreadyCoveredElsewhere()` helper in `src/lib/planner.js` computes,
for every not-yet-mastered candidate lesson, the full set of competencies its own exercises are
tagged with (`exercises.exercise_competencies`), and checks whether *every one* of them is already
at `'demonstrated'` or `'verified'` in the learner's `competency_progress`. `findNextLesson()` skips
any lesson for which that's true, the same way it already skipped a mastered one, and otherwise
behaves exactly as before. A lesson with no competency tags at all -- most pre-redesign content --
is never eligible to be skipped this way; it still requires actual mastery, unchanged.

**What this deliberately does not do, and why**: the skip is a *recommendation* change only. It
never writes to `lesson_progress`, never sets `is_mastered`, and never fabricates completion --
opening that lesson directly from `/learn` still shows its real, honest `not_started` (or whatever
it actually is). Mastery stays the database's job alone (`complete_lesson()`), exactly as the
Beginner Learning Experience milestone originally established. It also does not add any
`competency_prerequisites`-based gating: that table (00035) still has zero rows, for the same
reason documented when it was first left empty -- inventing prerequisite relationships without real
curriculum-design input would make the planner block progression on speculative data, which is
worse than not gating on prerequisites at all. The code is structured so that becomes a bounded
addition later, not a rewrite, once real prerequisite data exists.

**Testing**: `tests/integration/planner-competency-aware.test.js` (new, 2 tests) sets up a two-lesson
course where Lesson One's only exercise is tagged with a test competency, and generates genuinely
independent evidence for that same competency from two *separate* exercises in an entirely different,
not-enrolled course (so the evidence demonstrably came from "elsewhere," not from attempting Lesson
One itself): confirms the planner assigns Lesson One before that evidence exists; confirms it skips
to Lesson Two once the competency reaches `'demonstrated'`, while leaving Lesson One's own
`lesson_progress` row absent (never touched). The pre-existing
`tests/integration/progress-consistency.test.js` -- which proves an *untagged* lesson still requires
real mastery before the planner advances -- continues to pass unchanged, confirming no regression to
the original mastery-gating behavior. Full suite after this pass: `npx vitest run` -- 20 files,
**128/128** passing. `npx eslint .` -- clean. `npm run build` -- succeeds. Nothing applied to the
hosted project.

## The same competency-coverage signal now reaches the curriculum browser and the dashboard, not just the planner (2026-12-20, later the same day)

Phase 4/8 follow-up to the section above. The planner's own `lesson_progress`-primacy fix had a
gap: it only changed the planner's *recommendation*, which a learner never sees directly -- the
screens that actually render a lesson's state, the Learn tab's curriculum browser (`LessonRow` in
`src/app/(app)/learn/page.js`) and the dashboard's "lessons mastered" stat and assignment-button
label (`src/app/(app)/dashboard/page.js`), still read `lesson_progress` alone. Concretely: a lesson
the learner never opened, whose only competency was already genuinely demonstrated through a
different lesson's exercises or a partner assessment, still showed the plain gray "not started"
circle in the curriculum browser, and was invisible to every dashboard stat -- the same class of
`lesson_progress`-as-sole-authority conflict the brief's Phase 4 warns against, just on a different
screen.

**What changed**: `src/lib/planner.js`'s internal lesson-fetching logic was factored out into
`getOrderedLessonsAndMastery()` (shared by `findNextLesson()` and the new export below -- same
lesson universe and mastery definition the planner itself uses, not a second re-derivation) and a
new exported `getAlreadyCoveredLessonIds(supabase, userId)` returns the set of lesson ids this is
true for, across the learner's own active enrollments. Three call sites now use it:

- `listEnrolledCourseTree()` (`src/lib/queries/curriculum.js`) attaches `alreadyCoveredElsewhere`
  to every lesson in the tree it returns to the Learn tab.
- `loadDashboardData()` (`src/lib/queries/dashboard.js`) returns a new, separate
  `demonstratedElsewhereCount` stat, and flags whether *today's specific assignment* is itself
  one of these lessons (`assignment.alreadyCoveredElsewhere`), for the "Review lesson" vs. "Start
  lesson" button label.
- `src/lib/lesson-status.js`'s `getLessonDisplayStatus(progress, options)` gained an
  `alreadyCoveredElsewhere` option and a new `ALREADY_DEMONSTRATED` display state, kept distinct
  from `MASTERED` (a real `is_mastered` row always wins) so the UI never claims a learner passed a
  lesson's own exercises when the evidence actually came from elsewhere -- only that the skill is
  already covered. `LessonRow` renders it with its own badge/icon; the dashboard's "lessons
  mastered" stat is left with its original, narrower meaning (`is_mastered` only) and the new
  `demonstratedElsewhereCount` is a separate stat card, specifically so the two kinds of evidence
  are never conflated in what's reported to the learner.

**What this deliberately does not do**: none of this writes to `lesson_progress` or
`competency_progress` -- it is read-only derived display state, exactly like the planner's own use
of the same check. The progress page's lesson-history table (which only lists lessons that already
have a `lesson_progress` row, i.e. were actually attempted) was left unchanged: a lesson covered
purely by evidence elsewhere has no history row to begin with, and surfacing it there would require
rendering the full curriculum tree a second time for no benefit over the Learn tab, which already
does.

**Testing**: extended `tests/integration/planner-competency-aware.test.js` with a third test (now 3
total) against the exact same fixture the planner test already builds (Lesson One tagged, evidence
recorded via two separate exercises in a non-enrolled course): after the existing tests drive that
competency to `'demonstrated'`, it confirms `listEnrolledCourseTree()` flags Lesson One's
`alreadyCoveredElsewhere: true` while its `progress` stays `null` (never attempted, never faked),
confirms Lesson Two is not flagged, confirms `loadDashboardData()` reports
`demonstratedElsewhereCount: 1` while `masteredLessonsCount` stays `0` (nothing was actually passed
via its own exercises), and confirms today's assignment (now Lesson Two, per the planner test)
correctly reports `alreadyCoveredElsewhere: false` since Lesson Two itself isn't covered. Full
suite: `npx supabase db reset` clean, `npx vitest run` -- 20 files, **129/129** passing, `npx eslint
.` -- clean, `npm run build` -- succeeds, all 19 static routes generated. Nothing applied to the
hosted project.

## Correction: the section above was not the whole fix -- required progression itself still read lesson_progress alone (2026-12-20, later the same day)

The two sections above closed the *display* half of the Phase 4 gap (a badge, a stat card) and were
written up as if that closed Phase 4's `lesson_progress`-primacy item outright. On reassessment,
that overstated it: shared display logic doesn't help if the thing that actually *blocks* a learner
from moving forward is untouched, and one such gate was. `src/app/(app)/learn/page.js`'s
`LessonResults` -- what a learner sees immediately after finishing a lesson -- only offered a "Next
lesson" button when `progress.is_mastered` was true; otherwise the learner was left with "Retry
lesson" and no way to move on from that screen, with its own code comment explicitly calling this
"required sequential progression." That gate read `is_mastered` alone, same as the planner did
before its own fix, and nothing in the display-only work above touched it.

**What changed**: `LessonResults` now accepts an `alreadyCoveredElsewhere` flag (resolved in
`LessonDetail` via the same `getAlreadyCoveredLessonIds()` used everywhere else) and computes its
`passed` state via `getLessonDisplayStatus(progress, { alreadyCoveredElsewhere })` -- the identical
function and composition used by the curriculum browser and dashboard. A learner who scored well
below this lesson's own mastery threshold, but whose competency evidence already independently
shows they can do everything it teaches, now gets "Next lesson" instead of being stuck on "Retry
lesson," with a badge and message that say "Already demonstrated" rather than falsely claiming
"Mastered." A learner with neither is_mastered nor independent coverage is completely unaffected --
same Retry-only gate as before.

One clarification on what "elsewhere" means here, worth being explicit about: the underlying
`lessonsAlreadyCoveredElsewhere()` check (`src/lib/planner.js`) does not require the independent
evidence to come from a *different* lesson -- it only requires genuinely independent evidence
(distinct `exercise_id`s or `practice_session_id`s, per the `00038` fix), which two separately-graded
exercises within the very lesson just attempted already satisfy. That is intentional, not a bug: if
a lesson has, say, ten exercises and a learner answers the two that are tagged to a given competency
correctly but several untagged ones wrong, pulling the whole-lesson score below threshold, they have
still genuinely, independently demonstrated that specific competency -- being blocked from the next
lesson over unrelated untagged content would be exactly the "unnecessary repetition" Phase 7 warns
against. A lesson with no competency tags at all is never eligible for this -- it still requires
real `is_mastered`, unchanged.

**What this still deliberately does not do**: nothing here writes to `lesson_progress` or
`competency_progress`, or changes what `is_mastered`/the mastery badge/the mastery % mean -- a
learner who opens their own Progress page still sees the honest, unflattering truth (score 40%, not
mastered). This only changes whether they're allowed to *move forward* while that's true, once
independent evidence says the underlying skill is there. It also does not touch `complete_lesson()`
itself, which remains the sole, server-side, evidence-recomputed writer of `is_mastered` -- this is
purely a client-side navigation-gate change built on data `complete_lesson()` and the competency RPCs
already produce.

**Testing**: new `tests/integration/lesson-progression-competency-override.test.js` builds a lesson
with two competency-tagged exercises (answered correctly) and three untagged filler exercises
(answered incorrectly), drives the overall lesson score to 40% (well under the 80% threshold),
confirms `complete_lesson()` genuinely returns `is_mastered: false`, confirms the tagged competency
independently reaches `'demonstrated'`, then confirms `getAlreadyCoveredLessonIds()` includes this
exact lesson and that `getLessonDisplayStatus()` -- the same function and composition
`LessonResults` uses -- resolves to `ALREADY_DEMONSTRATED` with `passed: true`, and finally confirms
`lesson_progress.is_mastered`/`score` in the database are untouched (`false`/`40`), proving this is
a navigation-gate change only, never a mastery rewrite. Full suite: `npx vitest run` -- 21 files,
**130/130** passing, `npx eslint .` -- clean, `npm run build` -- succeeds. Nothing applied to the
hosted project.

## Lesson pause/resume was never actually implemented, despite being named in the methodology brief (2026-12-20, later the same day)

Phase 3's checklist named "15-45 minute session sizing, pause/resume" as an explicit acceptance
criterion, and it had never been verified against the real app. On inspection it wasn't just
unverified -- it genuinely didn't work. `LessonDetail` (`src/app/(app)/learn/page.js`) always
mounted with `index`/`doneCount` at `0`: a learner who answered 3 of 10 exercises, closed the tab,
and came back later saw every exercise presented as blank again from the first one, including the
three they'd already answered (though the underlying `exercise_attempts` rows were never lost --
only the UI's notion of "where you are" was).

**What changed**: `getLessonDetail()` (`src/lib/queries/curriculum.js`) now embeds each exercise's
own `exercise_attempts` and attaches the latest one's `response` as `previousResponse` (RLS already
scopes this to the caller's own rows; a client-side `user_id` filter is a safety net for callers
that bypass RLS, not the real enforcement). `ExerciseRunner`
(`src/components/exercises/exercise-runner.jsx`) accepts an optional `previousResponse` prop and,
when set, re-grades it on mount via the existing pure `gradeExercise()` function to reconstruct the
exact feedback the learner already saw, instead of a blank form -- no new data is stored, and
`onComplete` is never called for a reconstructed exercise (it already has a real attempt row; this
must never create a duplicate or re-run mistake-logging/competency-evidence side effects).
`LessonDetail` derives a `resumeIndex` at render time (counting leading exercises with a
`previousResponse`) and merges it with the session's own live `index`/`doneCount` via `Math.max`,
so resuming only ever raises the starting point forward, never overrides progress made within the
current session. A retry passes `previousResponse: null` regardless of what's in the database
(until the next reload), so "Retry lesson" still means a genuinely blank attempt, exactly as before.

**Why not an effect + setState**: the first implementation computed `resumeIndex` inside a
`useEffect` and called `setIndex`/`setDoneCount` from it. The project's lint config flags that
(`react-hooks/set-state-in-effect`) because it causes an avoidable extra render pass -- deriving the
value at render time via `Math.max` instead removes the effect entirely and is simpler.

**Testing**: two new unit tests in `tests/unit/exercise-runner.test.js` confirm `ExerciseRunner`
given a `previousResponse` renders directly in feedback state (both the correct and incorrect case,
including the exact "Correct answer: ..." text) without calling `onComplete` or showing the
answerable form. A new integration test file, `tests/integration/lesson-detail-resume.test.js` (3
tests), confirms `getLessonDetail()` against a real local Supabase instance: `previousResponse` is
`null` for every exercise before any attempt; it reflects the recorded response for exactly the
attempted exercise once one is recorded, leaving the rest `null`; and it reflects the *latest*
attempt, not the first one, when an exercise was answered more than once. Full suite after this
pass: `npx supabase db reset` clean, `npx vitest run` -- 22 files, **135/135** passing, `npx eslint
.` -- clean, `npm run build` -- succeeds, all 19 static routes generated. Nothing applied to the
hosted project.

## Diagnostic-vs-graded labeling: exercises now say whether they count toward the score (2026-12-20, later the same day)

The other half of Phase 3's "diagnostic-vs-graded labeling" acceptance criterion, alongside the
pause/resume fix above. There was no UI signal, on the exercise screen itself, telling a learner
whether their answer to a given activity counted toward their lesson score or was purely
instructional/practice -- they could only find out after finishing the whole lesson, from the
breakdown screen's "not counted toward mastery %" note on writing/speaking.

**What changed**: `ExerciseRunner` (`src/components/exercises/exercise-runner.jsx`) now renders a
small badge above every exercise -- "Teaching" for `explanation`, "Review" for `flashcard_set`,
"Self-assessed" for `writing_prompt`/`speaking_prompt`, and "Graded" for everything else
(`multiple_choice`, `fill_blank`, `sentence_order`, `reading_comprehension`,
`listening_comprehension`). The badge is keyed on `exercise.type`, which is exactly what
`complete_lesson()` checks (00030_lesson_mastery_system.sql) to decide what counts toward the
objective score -- deliberately not `exercise.stage` (teach/demonstrate/guided_practice/
independent_practice/assessment), which describes pedagogical sequencing but does not by itself
determine gradedness: a `guided_practice`-stage `multiple_choice` exercise is graded exactly like
an `independent_practice`-stage one, so labeling by stage would have been misleading.

**Testing**: 3 new unit tests in `tests/unit/exercise-runner.test.js` confirm the badge reads
"Graded" for an auto-graded type, "Teaching" for `explanation` (and not "Graded"), and "Review"
for `flashcard_set` (and not "Graded"). Full suite: `npx vitest run` -- 22 files, **138/138**
passing, `npx eslint .` -- clean, `npm run build` -- succeeds. Nothing applied to the hosted
project.

## The weekly-plan information-gap task's two partner cards were an honor-system instruction, not a UI-enforced split

Continuing the same "reassess, don't just trust an earlier note" pass: Phase 6's checklist item
already flagged this as `[~]`, not `[x]` -- "Partner roles are honor-system... not UI-enforced
per-role delivery" -- so it was picked up rather than left alone.

**What was actually wrong**: the week-17 "Der Wochenplan" information-gap exercise
(`speaking_prompt`, `content.taskType = 'information_gap'`) already stored each partner's secret
schedule separately in `content.partnerA`/`content.partnerB`, but the exercise's `instructions`
text dumped *both* cards into one block, with a "--- PARTNER A (cover this if you are Partner B)
---" header asking the two people reading it to voluntarily not read the other half. Since both
partners open the same lesson (on their own devices/accounts -- this app has no shared live
session), whichever role either of them picked, the other partner's full card was still sitting
in the same paragraph on their own screen. A learner curious enough to keep reading would see the
"gap" collapse instantly; nothing in the UI actually withheld it.

**What changed**: added `InformationGapTask`, a dedicated component in
`src/components/exercises/exercise-runner.jsx`, used instead of the generic `SpeakingPrompt` UI
whenever `content.taskType === "information_gap"`. It asks the learner to pick "I'm Partner A",
"I'm Partner B", or "Practicing alone (I'll do both roles)" *before* rendering any card content,
then renders only the chosen partner's `content.partnerA` or `content.partnerB` object -- the
other partner's card is never placed in that learner's DOM at all, not merely hidden by CSS, so
there is nothing to inspect or un-hide. `content.instructions` was rewritten to drop the embedded
per-partner text blocks (now redundant and newly impossible to safely show both of in one place)
and explain the role picker instead. The exercise's own `explanation` field (a private author
note, not learner-facing) was updated from "a planned, not-yet-built enhancement... partners are
trusted to keep their own half genuinely hidden" to describe what is now actually true.

`content.modelDialogue` spells out both sides' filled-in answers (it is a worked example of the
*finished* exchange), so showing it during partner mode would hand a curious learner the other
partner's secret schedule through the back door. It is now only shown in the "practicing alone"
path, and only after both cards have already been shown in sequence -- never in Partner A or
Partner B mode.

This also closes the adjacent Phase 6 gap ("individual (no-partner) alternative exists only as a
side note in `instructions` text... not a distinct guided flow"): "Practicing alone" is now a real
three-step flow (Partner A's card -> Partner B's card -> shared goal and self-assessment), not a
parenthetical instruction to simulate both sides unaided.

**Testing**: 4 new unit tests in `tests/unit/exercise-runner.test.js` (`describe("ExerciseRunner
information-gap task", ...)`) confirm: neither card is rendered before a role is chosen; choosing
Partner A renders only Partner A's card and never puts Partner B's card or the model dialogue in
the DOM; choosing Partner B renders only Partner B's card and `Save` submits `response.role` plus
a `"partner"` `assessmentMethod`; and the "practicing alone" path reaches Partner A's card, then
Partner B's card (with the other never present at the same time), then finally reveals the model
dialogue once both have genuinely been seen. Full suite after a fresh `npx supabase db reset`:
`npx vitest run` -- 22 files, **142/142** passing, `npx eslint .` -- clean, `npm run build` --
succeeds (19 routes). Nothing applied to the hosted project; `supabase/seed.sql` is local seed
content, not an applied migration, so editing it directly is not a violation of the append-only
migrations rule.

## Broadened pronunciation and partner-task coverage beyond the original two isolated examples

Phase 2/6's checklist carried an explicit, not-yet-met brief requirement: "broaden [pronunciation/
information-gap/partner tasks] throughout the curriculum rather than confining them to isolated
demonstrations." Before this change there was exactly one pronunciation-discrimination drill
(week 1, ich-Laut/ach-Laut) and exactly one genuine two-role information-gap task (week 17).

**What changed** (additive content only, no existing exercise edited or removed):
- A second pronunciation-discrimination drill, week 10 ("Describing your home"): a
  `listening_comprehension` exercise contrasting the long "ie" /iː/ in this lesson's own
  vocabulary word "Miete" against the short "i" in a near-homograph like "Mitte" (and this same
  lesson's "Zimmer") -- a classic A1 confusion, since both are spelled with "i". Same
  minimal-contrast-drill pattern as the existing ich/ach-Laut exercise (single TTS-spoken word,
  multiple-choice question identifying which sound category it belongs to).
- A second genuine two-role information-gap task, week 13 ("Talking about your profession and
  studies"): "Wer ist das?" -- each partner knows two of four people's professions/studies/future
  goals well and has a blank for the other two, and must ask in German ("Was ist ... von Beruf?",
  "Was studiert/lernt ...?", "Was möchte ... werden?") to complete their own card, using this
  lesson's own "von Beruf"/"studieren" vs. "lernen"/no-article-before-profession content. Built on
  the same `InformationGapTask` component and role-gated UI as week 17's task (see the section
  above), so this one is UI-enforced from the start, not retrofitted.

Both lessons' `estimated_minutes` stayed at 35 (verified: week 10 now 11 exercises/100 points,
week 13 now 11 exercises/105 points, both still comfortably inside the 15-45 minute range), and
both new exercises were automatically tagged to the correct competencies by the existing
week-number-driven `exercise_competencies` backfill in `supabase/seed.sql` (verified by querying
`exercise_competencies` for each new exercise after reseeding) -- no manual tagging step was
needed or added.

**Honesty note**: this is a bounded, additive broadening (2 more weeks out of 18 now have a
pronunciation drill beyond week 1's; 2 more weeks out of 18 now have a genuine information-gap
task beyond week 17's), not a claim that every week now has one of each -- the brief's "throughout
the curriculum" goal is better met than before, not fully exhausted. The checklist records it as
such.

**Testing**: fresh `npx supabase db reset`, `npx vitest run` -- 22 files, **142/142** passing
(unchanged -- this is curriculum content, not application code, so no new automated test was
needed or written for the new exercises themselves; the existing `InformationGapTask` unit tests
already exercise the new exercise's data shape generically), `npx eslint .` -- clean, `npm run
build` -- succeeds. Nothing applied to the hosted project.

## "Available time" is now a real planner input on the dashboard, not ignored

Phase 7's checklist had an explicit open item: "'Available time' (session length 15-45 min,
pause/resume) is not a planner input yet -- `daily_assignments` hands out one whole lesson's
exercise list regardless of a learner's stated available time."

**What this does and does not do**: a session is one whole lesson (20-40 minutes by design, per
Phase 3), and there is no content-level unit smaller than a lesson to swap in for a shorter
session -- so this does not re-scope *what* `daily_assignments`/the planner assigns. What it adds
is an honest answer to "can I actually finish this right now?", using data already on the
dashboard (the assigned lesson's `estimated_minutes`, due flashcard count, and the pause/resume
feature from earlier this session).

**What changed**: the dashboard (`src/app/(app)/dashboard/page.js`) now shows "How much time do
you have right now?" with four buttons (~15/30/45/60 min) under today's assignment. Picking one
compares it against the assigned lesson's `estimated_minutes` and shows a plain-language
recommendation: enough time to finish in one sitting; or, if short, either "review your N due
flashcards instead" (when any are due) or a reassurance that pausing mid-lesson is fine and it
remembers exactly where the learner left off. The choice is stored in `localStorage` keyed by
user id, not a new database column -- a same-device, zero-backend-cost preference, deliberately
not a durable per-user fact requiring a migration, RLS policy, and grant for what is genuinely
just decision support, not data the app needs to reason about anywhere else.

The value is derived at render time from `localStorage` plus an in-session override state
(`overrideMinutes ?? readStoredAvailableMinutes(user?.id)`), the same fix pattern as the lesson
pause/resume feature: an initial attempt synced `localStorage` into state via a `useEffect` +
`setState`, which `react-hooks/set-state-in-effect` correctly flagged as an error; reading it
directly at render time (guarded for the server-rendered static-export shell, where `window` is
undefined) needed no effect at all.

**Testing**: no new automated test was written for this specific page -- the project has no
existing dashboard-page component test to extend (unlike `exercise-runner.jsx`, which already had
one), and standing one up (mocking `useAuth`, the Supabase client, and `loadDashboardData`) for a
single client-only, non-grading UI affordance was judged not worth the infrastructure it would
require. This is recorded honestly rather than claimed as tested: verified instead by `npx eslint
.` -- clean (confirms the hook-order fix is correct) and `npm run build` -- succeeds, including
prerendering `/dashboard` itself (confirms the `typeof window === "undefined"` guard actually
prevents a server-render crash, not just that the logic looks right). Full suite unaffected: `npx
vitest run` -- 22 files, **142/142** passing (unchanged, since nothing here touches
tested query/grading logic). Nothing applied to the hosted project.

## De-emphasizing calendar-week framing, per Phase 8's explicit requirement and the schema's own stated intent

Phase 8's checklist listed "de-emphasizing calendar-week framing" among its specific requirements,
not yet implemented. It turned out the architecture had already quietly committed to this and the
UI/content just hadn't caught up: `00036_retention_and_curriculum_versioning.sql`'s own comment on
`modules.week_number` already says "a course's thematic units are no longer calendar-bound ...
this column is reused as a plain sequence/unit-order number (1..N within the course), not a
literal week" -- but the actual course title ("A1 Foundations - 16-Week Plan"), every module title
("Week N: Topic"), the dashboard header ("Week N"), two assessment titles ("A1 Level Review: Weeks
1-16", "Week 1-4 Checkpoint: ..."), an assessments-page section heading ("Weekly checkpoints"), and
the landing page's own description ("A 16-week A1 roadmap...") all still told the learner the
opposite: that this is a rigid, deadline-paced, calendar-week program. That directly works against
everything else built this session -- mastery-gated progression, competency-based "already
demonstrated" credit, pause/resume, and the new "available time" picker all assume a learner moves
at their own pace, not strictly one unit per calendar week. (It was also simply inaccurate by this
point: the course now has 17 modules, not 16, since week 17's SI9 unit was added earlier this
session.)

**What changed** (titles/labels only -- no schema, RLS, or grading logic touched):
- Course title: `'A1 Foundations - 16-Week Plan'` -> `'A1 Foundations'`; its description dropped
  "16-week" phrasing in favor of "organized into thematic units you work through at your own
  pace."
- Every module's title: `format('Week %s: %s', i, topic)` -> just the topic text (`v_week_titles[i]`
  directly), matching the precedent week 17's module already set (it was never given a "Week 17:"
  prefix). Description changed from `'Week %s of the A1 plan: %s.'` to a genuinely descriptive
  `'An A1 unit on %s: vocabulary, grammar, reading, listening, writing and speaking.'`. The
  `week_number` column itself is untouched -- still used internally for ordering and the
  week-number-driven `exercise_competencies` backfill -- only the learner-facing text changed.
- Two assessment titles: `'A1 Level Review: Weeks 1-16'` -> `'A1 Level Review: Units 1-16'`;
  `'Week 1-4 Checkpoint: ...'` -> `'Units 1-4 Checkpoint: ...'`.
- The assessments page's section heading: `"Weekly checkpoints"` -> `"Checkpoints"`
  (`src/app/(app)/assessments/page.js`), description reworded from "a few weeks of material" to
  "a few units of material."
- The dashboard header: `` `Week ${data.currentWeek}` `` -> `` `Unit ${data.currentUnit}` ``.
  The underlying query field (`src/lib/queries/dashboard.js`) was renamed from `currentWeek` to
  `currentUnit` to match -- it was always just `assignment.lesson.modules.week_number`, the same
  reused sequence number, under a name that implied something it no longer means.
- The landing page's curriculum feature description: dropped "16-week," now "a self-paced A1
  roadmap..." (`src/app/page.js`).
- `docs/DEPLOYMENT.md`'s seed-idempotency writeup updated to reference the new course title so it
  stays accurate as an operational doc, not a historical record.
- Two Playwright specs (not run this session -- no browser tool available, same as every other
  Playwright spec) updated to match, so they don't silently start failing against the new titles
  next time someone does run them: `tests/e2e/admin.spec.js`'s module-row locator (was `"Week 7:"`,
  now the week 7 topic text itself) and `tests/e2e/assessments.spec.js`'s three references to the
  checkpoint's old title/heading text.

**Deliberately left alone**: `modules.week_number`, `assessments.week_number`/
`recommended_after_week` (the column names and values) -- renaming a column requires a new
migration and touches `exercise_competencies`' own week-number-driven backfill query for no
behavioral benefit, since the comment in `00036` already documents the column's reused meaning.
Historical/narrative docs (`docs/ARCHITECTURE.md`, `docs/BETA_READINESS_REPORT.md`, `docs/PRD.md`,
`docs/CURRICULUM.md`) that describe a past state or snapshot were not rewritten -- `docs/
CURRICULUM.md` in particular is already explicitly superseded by `docs/EDUCATIONAL_ARCHITECTURE.md`
per that document's own opening section, so editing its historical wording would not change
anything live.

**Testing**: fresh `npx supabase db reset`, confirmed by direct query that the course, all 16
module titles/descriptions, and all three assessment titles now read as described above. Full
suite: `npx vitest run` -- 22 files, **142/142** passing (unaffected -- no test asserted on this
title text), `npx eslint .` -- clean, `npm run build` -- succeeds (19 routes). Nothing applied to
the hosted project.

## Targeted mistake remediation: the mistake log now links back to its own lesson, not just a checkbox

Phase 5's checklist carried an unreviewed item: "targeted mistake remediation beyond what predates
this session." The existing mechanism (Progress page's "Mistake log" card, predating this session)
let a learner mark a logged mistake `resolved` by hand, but offered no path back to the content
that caused it -- self-reported closure, not remediation. `mistake_logs.exercise_id` had existed
in the schema since `00005_vocabulary_srs.sql` and was already populated by `logMistake()`
(`src/lib/queries/curriculum.js`), just never read back out for this purpose.

**What changed**: the Progress page's `mistake_logs` query
(`src/app/(app)/progress/page.js`) now embeds `exercises(lesson_id, lessons(id, title))`. Each
unresolved mistake with a resolvable exercise now shows a "Practice again: {lesson title}" button
linking to `/learn?lesson={id}`, next to the existing "Mark resolved" button -- both stay
available; neither replaces the other. A mistake logged with no `exercise_id` (the column is
nullable, `on delete set null`) simply shows no such button, handled as the normal case it is, not
an error path.

**Testing**: new `tests/integration/mistake-remediation-link.test.js` (2 tests) against a real
local Supabase instance, under the signed-in user's own RLS: confirms the embedded query resolves
the correct lesson id/title for a mistake tied to a real exercise, and confirms it returns a null
`exercises` relation (not an error) for a mistake logged with `exercise_id: null`. No existing
component test covers this page, so these are data-layer tests of the exact query shape the page
uses, the same convention as this session's other query-layer tests.

**A pre-existing test-infrastructure bug found and fixed while adding this test**: running the
full suite surfaced an intermittent `duplicate key value violates unique constraint
"beta_invitations_email_key"` failure in an unrelated file (`progress-consistency.test.js`), which
disappeared on every individual re-run. Root cause: `tests/integration/helpers.js`'s
`createSignedInUser()` generated test emails from `` `rls-test-${Date.now()}-${counter}` ``, where
`counter` resets to 0 per vitest worker/module -- with enough integration test files running in
parallel workers, two workers calling it in the same millisecond with the same counter value
collide. Adding one more parallel caller (this new test file) made that collision likely enough to
actually observe. Fixed by appending `crypto.randomUUID()` to the generated email, making a
same-millisecond, same-counter collision across workers practically impossible without needing any
cross-worker coordination. Re-ran the full suite twice after the fix with no recurrence (previously
reproducible on the very next run). This was a real, pre-existing flakiness in the test harness
itself, not a regression in anything tested -- documented here rather than silently worked around,
per the standing rule against treating a red test as something to retry past rather than diagnose.

Full suite after the fix: `npx vitest run` -- 23 files, **144/144** passing (run twice, both clean),
`npx eslint .` -- clean, `npm run build` -- succeeds. Nothing applied to the hosted project.

## Information-gap role isolation moved to the actual data-access boundary, not just the DOM (2026-12-20, later the same day)

The redesign brief's governing continuation message explicitly called out that the Phase 6 fix
above ("UI-enforced, not honor-system") was still not a real confidentiality boundary: "Verify
information-gap role isolation at the data-access boundary where actual confidentiality is
required, not merely by hiding content in the DOM." That assessment was correct. Checked the
actual RLS policy on `exercises` (`00003_curriculum.sql`): `using (status = 'published' or
is_admin())` -- a plain row-level policy. It can restrict which *rows* an authenticated user sees,
not which *parts of one row's `content` jsonb column* they see. Every authenticated client,
including this app's own `getLessonDetail()` fetch before Phase 6 even existed, received both
partners' full secret cards and the answer-revealing `modelDialogue` in the same HTTP response --
Phase 6's role picker only decided what to *render* from data the client had already received in
full. Anyone with DevTools, a proxy, or a raw REST call could read both sides regardless of which
role (if any) they'd picked in the UI.

**What changed.** New migration `00039_information_gap_data_boundary.sql`:

- A new table, `information_gap_roles (user_id, exercise_id, role)`, `unique (user_id,
  exercise_id)`, RLS-protected (`select`/`insert` for the owning user or an admin). **Deliberately
  no update policy and no owner-delete policy** -- only `is_admin()` can delete a row. A role
  choice is permanent once made. This is load-bearing, not an oversight: if a learner could switch
  roles on the same exercise, they could pick A, read A's card, switch to B, and read B's card too
  -- two legitimate calls recreating the exact leak this migration exists to close. It mirrors this
  codebase's existing "no self-service path to admin" philosophy (`user_roles`/
  `promote_to_admin()`, see above) applied to a different sensitive field.
- `filter_information_gap_content(content, role)`: a private SQL helper (never granted to
  `authenticated`, only callable by other `SECURITY DEFINER` functions, the same pattern as
  `recompute_competency_progress_for` in `00035`) that strips `partnerA`/`partnerB`/
  `modelDialogue`/`modelDialogueEn` according to the caller's actual role. `role = 'alone'` gets
  everything (no second real person's privacy to protect in solo practice); `'A'` keeps only
  `partnerA`; `'B'` keeps only `partnerB`; no role on file strips both.
- `get_lesson_exercise_content(lesson_id)`, `security definer`, granted to `authenticated`: the
  **only** path the client now uses to read `exercises.content`/`correct_answer` for a lesson.
  Looks up the caller's own `information_gap_roles` row per exercise and filters accordingly;
  every exercise that isn't an information-gap task passes through completely unfiltered.
- `choose_information_gap_role(exercise_id, role)`, `security definer`, granted to
  `authenticated`: validates the exercise is actually an information-gap task and is
  published-or-admin, `insert ... on conflict (user_id, exercise_id) do nothing` (first choice
  wins, silently ignoring a later different request), then returns the role **actually on file**
  filtered the same way -- so a rejected switch attempt gets back the original role's content, not
  the one it asked for, and never a lie about what the server will do next time either.

`src/lib/queries/curriculum.js`'s `getLessonDetail()` now fetches `content`/`correct_answer` via
`supabase.rpc("get_lesson_exercise_content", ...)` instead of selecting those columns directly
from `exercises`, and exports a new `chooseInformationGapRole()` that calls the new RPC.
`InformationGapTask` (`src/components/exercises/exercise-runner.jsx`) no longer tracks role as
independent client state -- it derives the effective role from the *shape* of the content it was
actually given (partnerA without partnerB means role A is already on file; both present means
alone; neither means no role chosen yet), and picking a role for the first time calls
`onChooseRole` (wired through from `learn/page.js`) and renders whatever the server hands back,
rather than assuming the client already has the data to show.

**A second, previously-undocumented finding, worth keeping for every future new-table migration
in this project:** the first integration-test run after applying `00039` failed an assertion that
a non-owner `UPDATE` on `information_gap_roles` would error. It didn't. Querying
`information_schema.role_table_grants` directly showed `anon` and `authenticated` already had
**all** privileges, including `UPDATE`, on the brand-new table -- before any explicit grant
statement in the migration had even run. The local Supabase CLI's Postgres bootstrap auto-grants
broad table privileges to `anon`/`authenticated`/`service_role` at `create table` time, as a
local-dev convenience. **The hosted project's actual Postgres defaults do not do this** -- this is
exactly the asymmetry `00016_explicit_api_grants.sql` exists to correct for every table that
predates it, and it turns out it applies just as much to a table created today. Fixed by adding
`revoke all on public.information_gap_roles from anon, authenticated;` before the intended
`grant select, insert, delete ... to authenticated;`. Re-verified via `role_table_grants` that
`authenticated` now has exactly `DELETE, INSERT, SELECT` (no `UPDATE`) and `anon` has nothing.
Without this revoke, local testing of "no self-service update" would have silently passed for the
wrong reason (RLS matching zero rows on a privilege-valid request) while hosted would have thrown a
real permission error on the same request -- a gap between what local verification proves and what
actually runs on the hosted project. **Any future migration that creates a new table in this
project must include an explicit `revoke all ... from anon, authenticated` before its intended
grants**, or its local test run is not representative of hosted behavior.

A second test-assertion fix followed from the same cause understood correctly: `DELETE` *is*
legitimately granted to `authenticated` at the table level (support for an admin's own delete path
through the same grant, since `is_admin()` is a row-level condition, not a separate Postgres role),
so a non-admin's delete attempt is privilege-valid and RLS-blocked -- a silent zero-row no-op, not
an error. The test was corrected to assert that the row is still present afterward (`stillThere.
role === 'A'`) rather than expecting a thrown error, which is the actual, correct security
property: ownership of a role choice cannot be revoked or changed by its own owner, enforced by RLS
matching zero rows rather than by a privilege denial.

**Testing**: `tests/integration/information-gap-data-boundary.test.js`, 7 tests against a real
local Supabase instance with two distinct real signed-in users, confirms: (1) unfiltered content
before any role is chosen strips both cards but keeps `instructions`/`sharedGoal`; (2) choosing
role A returns and continues to return only `partnerA`; (3) a second, different real user choosing
role B on the same exercise gets only `partnerB` -- genuine isolation between two accounts, not
just two code paths; (4) the sticky-role guarantee -- a second call requesting a different role is
silently ignored, a direct `UPDATE` by the owner errors (no grant), a direct `DELETE` by the owner
is a no-op (RLS, not error); (5) `alone` mode gets full content including the model dialogue; (6)
choosing a role for a non-information-gap exercise is rejected; (7) an ordinary exercise's content
passes through `get_lesson_exercise_content` completely unfiltered. All 7 pass.
`tests/unit/exercise-runner.test.js`'s information-gap tests were updated to match: the fixture no
longer contains both partner cards up front (that would no longer be the real shape of what the
server sends before a role is chosen), and a mocked `onChooseRole` stands in for the RPC, plus a
new test confirms a rejected `onChooseRole` call surfaces an error and leaves the role picker
in place rather than silently losing the learner's click.

Full suite after this change: `npx vitest run` -- 24 files, **152/152** passing (unit and
integration together, including the new boundary test and the updated component tests),
`npx eslint .` -- clean, `npm run build` -- succeeds (static export unaffected: the new RPC is
called from the browser client exactly like every other Supabase call in this app, same as the
constraint in `AGENTS.md` requires). Nothing applied to the hosted project; everything run against
the local Supabase CLI stack only.

## Competency prerequisites: populated, then actually wired into the planner (2026-12-20, later the same day)

The redesign brief's governing continuation message, item 2, was direct: "Research and establish
appropriate competency prerequisite relationships using the educational architecture and syllabus.
Populate and validate them rather than leaving the prerequisite system empty." `competency_
prerequisites` (`00035_competency_framework.sql`) had sat at zero rows since that migration, for a
reason documented inline at the time in `src/lib/planner.js`: inventing relationships without real
curriculum-design input would make the planner block progression on speculative data. That
rationale no longer applies -- the project already has real curriculum-design input for this,
written up before this session in `docs/A1_SYLLABUS.md` Section 2 (every competency's anchor
unit(s) and spiral-reinforcement unit(s)) and `docs/EDUCATIONAL_ARCHITECTURE.md` Section 3's four
sequencing principles. The governing message's authorization to populate this from exactly that
research, rather than continuing to defer, is what changed.

**What was populated.** `supabase/seed.sql` gained a new insert block (right after the
competencies insert, above the idempotency guard, so it reapplies safely on every seed run just
like the competencies themselves) adding 21 rows to `competency_prerequisites`. Each edge encodes
a real communicative or structural dependency, not a mechanical "everything taught earlier is a
prerequisite of everything taught later":

- Receptive before productive in the same content domain: `SI4`/`R4` (asking for/reading
  directions) depend on `L3` (listening comprehension of directions).
- Present-tense description before past-tense narration -- the architecture doc's "structural
  buildability" principle applied directly: `SP5` (talk about a past event) depends on `SP3`
  (describe one's daily routine).
- A broader transactional skill composed from a narrower one: `SI6` (handle a transactional
  exchange) depends on `SI3` (make a simple purchase/request).
- A productive skill depending on the receptive numeric/temporal competency its own content
  actually requires: `SI3`, `SI5`, `SP3`, `R3` all depend on `L2` (understand numbers/prices/times
  aloud).
- A competency that is a direct elaboration of an earlier one's domain: `SP1`/`SP2`/`SP4`/`SI9`/
  `W2` depend on `SI2` ("ask/answer simple personal questions" already covers name, origin, age,
  home, family, job -- describing one's home, people, job, likes, or writing a personal message
  are each an elaboration of that same question set, not an unrelated fresh skill).
- A later writing competency extending an earlier one, or the spoken content it writes about: `W4`
  depends on `W2` and on `SP3`; `W3` (a formal message requesting an appointment) depends on `SI5`
  (making an appointment) and on `SI8` (the formality register a formal message requires).

Genuinely foundational competencies -- `SI1`, `SI7`, `SI8`, `W1`, `L1`, `R1`, `R2` -- were
deliberately left with no prerequisite, which is correct, not an omission: nothing in the syllabus
actually requires another competency before them. Before writing the SQL, every edge was checked by
hand against this project's own `tmp_week_competency` map (further down in `supabase/seed.sql`,
the actual current first-taught week of each of the 27 competencies in the existing content, not
the still-unapplied Phase D 16-unit reordering `docs/A1_SYLLABUS.md` describes) to confirm no edge
names a prerequisite taught *after* the competency it supports, and the resulting graph has no
cycle (verified by inspection: every edge points toward one of six roots -- `SI1`, `L1`, `L2`,
`L3`, `SI8`, or further toward `SI2`/`SP3`/`SP2`/`W2`, none of which point back).

**Populating it was not the whole fix.** A table nothing reads changes no actual behavior, which
would not satisfy "populate and validate" as anything more than inert data. `src/lib/planner.js`'s
`lessonsAlreadyCoveredElsewhere()` -- the function whose own doc comment had explicitly deferred
this -- now reads `competency_prerequisites` for real: a competency's `demonstrated`/`verified`
status only counts toward marking a lesson "already covered" (safe to skip in the daily planner's
next-lesson selection) if every one of its own prerequisites has itself reached at least
`practiced` for that learner. A competency with no prerequisites behaves exactly as before (the
`.every()` over an empty prerequisite list is vacuously true), so the existing
`lesson-progression-competency-override.test.js` test (which uses a prerequisite-free throwaway
test competency) needed no changes and still passes unmodified.

**Testing.** New `tests/integration/competency-prerequisite-gating.test.js` (2 tests) against a
real local Supabase instance, using the actual seeded `SP5 -> SP3` edge (not a synthetic one, and
the test fails loudly in `beforeAll` if that edge is ever removed from `seed.sql`): (1) a learner
who demonstrates `SP5` through two genuinely independent correct answers, while `SP3` has no
evidence at all, does *not* get the `SP5`-teaching lesson marked as already covered; (2) once that
same learner separately earns one piece of evidence for `SP3` (reaching `practiced`, via a
throwaway exercise in an entirely different lesson, mirroring how real prerequisite evidence would
actually arrive), the same lesson *does* become marked covered. Both pass.

Full suite after this change: fresh `npx supabase db reset`, `npx vitest run` -- 25 files,
**154/154** passing, `npx eslint .` -- clean, `npm run build` -- succeeds. Nothing applied to the
hosted project.

## Grammar-pattern retention and targeted weak-concept remediation (2026-12-20, later the same day)

Item 3 of the redesign brief's governing continuation message: "Design and implement
grammar-pattern retention and targeted weak-concept remediation. Introduce appropriate schema and
content changes where necessary." Nothing in the schema before this distinguished a structural
grammar point (e.g. "separable verbs", "the Perfekt tense") from the communicative competency that
happens to use it: `competencies` (00035) are can-dos ("ask for directions"), and a learner could
keep mixing up one specific grammar rule while still passing exercises tagged to the broader
competency it supports, with nothing noticing that one *specific* pattern is the recurring problem
or scheduling it for spaced review the way vocabulary and competencies already are.

**Schema** (`00040_grammar_patterns.sql`): `grammar_patterns` (id, cefr_level_id, code, title,
description, example_de, example_en, sort_order) and `exercise_grammar_patterns` (exercise_id,
grammar_pattern_id, is_primary) mirror `competencies`/`exercise_competencies` exactly -- same RLS
shape (authenticated read, admin write), same explicit grants. `flashcards.grammar_pattern_id` was
added and `flashcards_subject_check` (00036) extended from "exactly one of vocabulary_id/
competency_id" to "exactly one of vocabulary_id/competency_id/grammar_pattern_id", so a grammar
pattern reuses the exact same SM-2 review queue (`src/lib/srs.js`) vocabulary and competencies
already use, rather than a third parallel scheduling mechanism. The local-vs-hosted grant-default
divergence documented earlier this session (local Supabase auto-grants privileges hosted does not)
was applied here too: both new tables get an explicit `revoke all ... from anon, authenticated`
before their intended grant, verified afterward via `role_table_grants`.

**Content**: `supabase/seed.sql` gained 16 `grammar_patterns` rows, one per distinct new grammar
point actually introduced across the 17 existing weeks (each week's own "Grammar focus: ..."
explanation exercise already named it, e.g. week 6's "separable verbs, telling the time, and
sequencing a routine", week 15's "forming the Perfekt tense"). Week 16 introduces no new pattern
(its own explanation exercise says so outright: "This week: no new grammar, just connecting
everything you know") and is tagged to GP15 (the Perfekt tense) as genuine spiral reinforcement,
not a fresh pattern invented to fill the week. Every week's surrounding multiple_choice/fill_blank/
sentence_order exercises are tagged to that week's pattern -- **except week 1**, whose
skill='grammar' exercises genuinely cover two unrelated things (GP1's "heißen" vs. "sein", and the
repair-strategy phrases that are SI7's competency, not a grammar pattern at all: "Wie bitte?",
"Können Sie das wiederholen?", spelling something out). Tagging the whole week to GP1 the way every
other week is tagged would have mislabeled three exercises as a grammar rule they do not teach, so
week 1 is matched by exercise content instead of blanket by week, and the three repair-strategy
exercises are deliberately left with no grammar-pattern tag at all -- correct, not a gap, the same
way `exercise_competencies` already leaves some exercises untagged where no real tag applies.

**Retention**: `scheduleGrammarPatternReview()` (new `src/lib/queries/grammar.js`) mirrors
`addVocabularyToFlashcards()` exactly -- the first time a learner's attempt touches an exercise
tagged to a grammar pattern, that pattern enters the spaced-review queue immediately, regardless of
whether this one attempt was correct, per `docs/EDUCATIONAL_ARCHITECTURE.md` Section 4's "every new
item enters spaced review from the moment it is first taught." This is deliberately different from
competency flashcards (scheduled only once `demonstrated`/`verified`, a mastery-maintenance signal)
because a grammar pattern's retention need starts at first exposure, the same as vocabulary's, not
at mastery. Wired into `src/app/(app)/learn/page.js`'s `handleComplete`, alongside the existing
competency/vocabulary scheduling. The practice page (`src/app/(app)/practice/page.js`) now renders
a third flashcard shape (rule + German/English example) alongside vocabulary and competency cards.

**Targeted weak-concept remediation**: `getWeakGrammarPatterns()` (same new file) is the part that
actually targets a weak *concept*, not just a weak *exercise* -- it aggregates every unresolved
`mistake_logs` row whose exercise is tagged to a grammar pattern, grouped by pattern, with a
mistake count and a link back to the lesson that caused it. This is a different, coarser-grained
signal than Phase 5's existing per-mistake "Practice again" link (which stays unchanged): that link
is per-exercise; this is per-underlying-pattern, so a learner who gets three different exercises
wrong across two different lessons, all because of the same separable-verb word-order mistake,
sees one aggregated card naming the actual pattern, not three disconnected log entries. Surfaced in
a new "Grammar patterns needing more practice" card on the progress page.

**Testing**: new `tests/integration/grammar-pattern-retention.test.js` (5 tests) against a real
local Supabase instance: (1) encountering a tagged exercise schedules exactly one flashcard with
only `grammar_pattern_id` set, and a second encounter is a no-op, not a duplicate or an error; (2)
an untagged exercise schedules nothing; (3) an unresolved mistake against a tagged exercise
surfaces that pattern with the correct mistake count and lesson link; (4) a mistake against an
untagged exercise contributes nothing; (5) resolving the mistake removes the pattern from the weak
list. All 5 pass.

Full suite after this change: fresh `npx supabase db reset`, `npx vitest run` -- 26 files,
**159/159** passing, `npx eslint .` -- clean, `npm run build` -- succeeds. Nothing applied to the
hosted project.

## Lesson granularity: one long weekly lesson split into two mastery-gated micro-lessons (2026-12-20, later the same day)

**What was wrong**: every week from 2 through 17 (the "new unit", week 17) taught vocabulary,
grammar, reading, listening, writing and speaking as a single 35-40 minute lesson, gated by one
`complete_lesson()` call at the very end. `docs/EDUCATIONAL_ARCHITECTURE.md` Section 3 explicitly
recommends shorter, 12-20 minute units over this shape, and the app itself already had a working
precedent that contradicted its own weeks 2-17: week 1 already had two lessons per module (added
in an earlier, unrelated fix for a missing SI7 repair-strategies lesson), proving the schema and
UI fully support more than one lesson per module with no code change at all. Architectural support
for competency tagging across many exercises in one lesson does not make one long lesson a sound
beginner learning unit -- a learner had to complete all 9-14 exercises of a week in one sitting (or
leave genuine progress unsaved) before `lesson_progress` recorded anything as mastered.

**What changed**: `supabase/seed.sql` was restructured, week by week, so that each of weeks 2-17
is now two lessons instead of one, split at the natural teach/apply seam already present in every
week's exercise ordering:

- **Part 1 of 2 ("Learn the Basics")**: the grammar explanation, the worked-example reading, the
  vocabulary flashcard set, and the guided-practice drills (multiple_choice/fill_blank/
  sentence_order) -- `skill_focus = ['vocabulary','grammar']` (plus `pronunciation` where a week's
  pronunciation drill sits in this half), 15-18 estimated minutes. The week's `curriculum_resources`
  stay attached to this lesson, since it is still the original lesson row (the split only adds a new
  *second* lesson; Part 1 keeps the original lesson id). `vocabulary.lesson_id` and the
  `flashcard_set` exercise's vocabulary-id lookup are consequently unaffected.
- **Part 2 of 2 ("Put It Into Practice")**: the reading/listening comprehension, writing prompt,
  and speaking prompt(s) -- `skill_focus = ['reading','listening','writing','speaking']` (plus
  `pronunciation` for week 10's and week 17's pronunciation-tagged listening exercises, which the
  split correctly kept with their actual position in each week rather than its `skill` label), 18-22
  estimated minutes. Each is a genuinely new, independently `complete_lesson()`-gated lesson.

Two weeks needed a non-default split point, found by checking each week's actual exercise
`sort_order`, not assumed from the usual pattern: week 6 has an extra guided-practice drill (4
instead of 3), so its split falls after `sort_order=7` instead of 6. Week 13's and week 17's
information-gap speaking exercises are tagged `stage='guided_practice'` even though they sit after
`independent_practice`/`assessment` exercises in `sort_order` (a pre-existing, documented
pedagogical-sequencing anomaly, not something this change introduced) -- the split was done by
`sort_order` position, which correctly moves both information-gap tasks into Part 2 where they
belong communicatively, not by `stage` label, which would have wrongly left them in Part 1.

No new curriculum versions were created to do this -- `supabase/seed.sql` is reference content for
the existing "A1 Foundations" course and is safely re-applied by `npx supabase db reset`, exactly
like the competency-prerequisite and grammar-pattern data added earlier this session. No schema
change was needed or made.

**Verification**: after a fresh `npx supabase db reset`, direct SQL confirmed every one of the 17
modules now has exactly 2 lessons (week 1 already did); every Part 1 lesson still carries exactly
2 `curriculum_resources` rows (matching its original week, none orphaned or duplicated); the 8
`curriculum_resources` rows with `lesson_id = null` are pre-existing general reference links,
unrelated to this change; `exercise_competencies` (472 rows) and `exercise_grammar_patterns` (53
rows) tagging -- which joins through `modules.week_number`, not through any single lesson -- still
tagged every exercise correctly across both lessons of a module, since that join was never
lesson-scoped in the first place. Full suite after this change: fresh `npx supabase db reset`,
`npx vitest run` -- 26 files, **159/159** passing (no test hardcodes one-lesson-per-module against
the seeded course; the tests that create their own lessons use the service-role admin client
against ad hoc test courses, unaffected by this change), `npx eslint .` -- clean, `npm run build`
-- succeeds. Nothing applied to the hosted project.

## Content audit: competencies are taught/practised/reinforced everywhere, but most weeks had no standalone assessment (2026-12-20, later the same day)

**What was checked**: item 4 of the redesign brief's governing continuation message asked to
"complete the broader educational content audit and ensure competencies are genuinely taught,
practised, independently assessed and reinforced." Ran a direct query joining every one of the 27
A1 competencies (`L1-4`, `R1-4`, `SI1-9`, `SP1-6`, `W1-4`) through `exercise_competencies` to the
exercises that evidence them. Every competency had a nonzero count of `guided_practice`
(practised) exercises, a nonzero count of `independent_practice`/`assessment` (independently
graded within the lesson) exercises, at least one lesson tagged `has_primary_exercise = true` (a
mode-matching exercise, not just incidental reinforcement), and reinforcement via the existing
competency-flashcard scheduling (`scheduleCompetencyReview()`, wired in an earlier phase this
session) -- so "taught, practised, reinforced" was already genuinely satisfied everywhere.

**What was actually missing**: "independently assessed" is stricter than an `assessment`-stage
exercise embedded in the same lesson that just taught the content -- that is still part of the
lesson a learner just finished, not a separate check. Querying `public.assessments` found only
three standalone assessments existed at all: a practice assessment after week 2, a checkpoint
after week 4, and the final exam after week 16 -- weeks 5-15 and week 17 had no standalone
assessment whatsoever, leaving most of the course without a genuine independent check.

**What changed**: added three new checkpoint assessments (Units 5-8, Units 9-12, Units 13-15,
`recommended_after_week` 8/12/15) and one practice assessment for week 17
(`recommended_after_week` 17), each with 4-6 questions sampling grammar/vocabulary/reading/
writing/speaking from its own week range, following the existing Units 1-4 checkpoint's format
and grading-mode split (`auto` for grammar/vocabulary/reading multiple-choice and fill-blank,
`self` for writing/speaking) exactly. All content drawn from the project's own already-seeded
lesson material, not invented. No schema change needed -- content-only, in `supabase/seed.sql`.

**Verification**: fresh `npx supabase db reset` + direct query confirms 7 total assessments now
span every week range (2, 4, 8, 12, 15, 16, 17) with no gap; `npx vitest run` -- 26 files,
**159/159** passing, `npx eslint .` -- clean, `npm run build` -- succeeds. Nothing applied to the
hosted project.

## Browser-driven E2E verification actually ran this session, and found a real regression (2026-12-20, later the same day)

**What changed**: item 8 of the redesign brief's governing continuation message asked to "perform
browser-based testing using the repository's existing Playwright tooling where the execution
environment permits." Every prior pass this session recorded this as not attempted; this pass
actually ran `npm run test:e2e` (the full suite, both `chromium-desktop` and `mobile-viewport`
projects, 46 tests) against a freshly reset local Supabase instance.

**Result, first run**: 45/46 passed. The one failure was a genuine regression introduced by this
session's own lesson-granularity split (see that section above): `tests/e2e/admin.spec.js`'s
content-publishing test asserted that a status-cycling click produced text matching the row's
*whole* module block, but week 7's module now has two lessons instead of one, both independently
"published" from seed -- so the assertion's locator matched two lesson-status badges at once
(a Playwright strict-mode violation) instead of the module's own single status button it meant to
check. Fixed by scoping the assertion to the module's own status button directly rather than
anywhere in the row. Not a product bug: the publish/unpublish feature itself worked correctly in
every run; only the test's own locator became ambiguous once a second lesson existed.

**Also added**: a genuine gap found while reviewing item 7 (remaining authentication
requirements) -- a signed-in learner had no way to change their password without signing out,
requesting a reset email, and clicking the link (`/settings` had profile/preferences/export/
delete, but no password change). Added a "Password" card to Settings
(`src/app/(app)/settings/page.js`) with a `changePasswordSchema` (`src/lib/validation/schemas.js`)
requiring the current password, re-verified via `supabase.auth.signInWithPassword()` before
calling `supabase.auth.updateUser({ password })` -- so a signed-in but unattended device can't have
its password changed by whoever is sitting at it without knowing the current one. A stable
`aria-label="Account menu"` was added to the account dropdown trigger in
`src/components/nav/app-shell.jsx` so "Log out" (previously only reachable by clicking visible
display-name text, hidden on narrow viewports) is reliably testable on both desktop and mobile.

**Verification**: new `tests/e2e/settings-account.spec.js` test ("changing the password in
Settings actually takes effect") confirms the old password stops working and the new one logs in,
on both `chromium-desktop` and `mobile-viewport`. Full re-run of `npm run test:e2e` after both
fixes: **46/46 passing** on both projects (now 48 tests with the new one, all passing). Full suite
otherwise: fresh `npx supabase db reset`, `npx vitest run` -- 26 files, 159/159 passing,
`npx eslint .` -- clean, `npm run build` -- succeeds. Nothing applied to the hosted project.

## Critical production deployment gap: the redesigned curriculum has never reached the hosted database (2026-12-20, later the same day)

**What was found (a source-code review by the user, not self-discovered)**: every piece of this
session's redesigned curriculum content -- the competency framework, `competency_prerequisites`,
`grammar_patterns`, the lesson-granularity split, and the new checkpoint/practice assessments --
was built by editing `supabase/seed.sql`. Per "Automated deployment architecture" in
docs/DEPLOYMENT.md, the GitHub-triggered automatic deploy runs `supabase db push --remote`
(migrations/schema only) and **never** runs `seed.sql`; seeding a hosted project is a separate,
one-time manual step (`db push --include-seed --remote`) that this project's hosted database went
through exactly once, at bootstrap, with the *pre-redesign* curriculum, before this redesign
existed. Real learner accounts and progress now sit on top of that pre-redesign curriculum.
**Every curriculum change this redesign made has therefore stayed local-only; none of it has ever
reached the hosted database**, regardless of what any earlier pass's own "verified locally" claims
correctly said (those claims were accurate about *local* verification; they did not claim hosted
deployment, but did not surface this gap either). Re-running `seed.sql`'s one-time seed step is
not a fix: its own idempotency guard returns immediately if an A1 course already exists, skipping
*all* content below that point -- old and new alike -- so it would add nothing to hosted as-is.

**What changed**: `supabase/migrations/00041_curriculum_production_transition.sql` defines
`public.apply_curriculum_transition()`, an additive, idempotent `SECURITY DEFINER` SQL function
(not called from `seed.sql`, and not called by this session against any hosted database) that
upgrades an *existing* A1 course in place: finds it by `cefr_level_id` rather than by title (see
the next paragraph), adds the competency framework/prerequisites/grammar patterns and their
exercise tagging, splits each of weeks 2-16's one original lesson into the two redesigned halves
*in place* (the original row keeps its id; only the new second lesson is a new row, and only the
later exercises are repointed to it by `exercise_id`, which every attempt/mastery table keys on,
not `lesson_id`), adds the week-17 unit and the four new assessments if missing, and never deletes,
truncates, or touches any learner-owned table. See docs/DEPLOYMENT.md's new "Applying the
curriculum transition to an existing (hosted) database" section for the exact procedure, the
acceptance-check queries, and the full local verification this paragraph summarizes.

**Also fixed**: `seed.sql`'s idempotency guard matched an exact course title string
(`'A1 Foundations'`), but that title had already changed once in this project's own history
(`'A1 Foundations - 16-Week Plan'` -> `'A1 Foundations'`, this session's own calendar-de-emphasis
work) -- entirely locally, since the only seeding the hosted project has ever had was *before* that
rename. A title-exact guard run against hosted would not have recognized the existing course under
its real (old) title and would have inserted a duplicate. The guard now matches on `cefr_level_id`
existence alone; there is only ever one A1 course, so no information is lost by dropping the title
check.

**Verification (local only, exactly per this task's own constraint -- nothing run against
hosted)**: reset a local database to a fresh, never-seeded state and confirmed
`apply_curriculum_transition()` logs a notice and returns without error (no A1 course exists yet
to transition). Reset again, let `seed.sql` apply its full current content, then called the
function once: identical row counts before and after (no duplication against an
already-fully-redesigned database), and a second call produced identical counts again (confirming
re-application safety). Built a disposable fixture that reverts a freshly-seeded database to a
faithful pre-redesign shape -- deletes the entire competency/grammar-pattern framework and the
week-17 unit, re-merges each week 2-16's two lessons back into their original single row, reverts
the course title to its real old value -- and adds one representative learner: enrolled, with
`lesson_progress` on the week-1 and week-2 (merged) lessons, `exercise_attempts` specifically on
the exercises the split later moves into the new "Part 2" lesson, and a `flashcards`/
`flashcard_reviews` pair. Calling the function against that fixture once produced row counts
identical to the fresh-database case (1 course/17 modules/34 lessons/187 exercises/7 assessments/
27 competencies/21 prerequisites/16 grammar patterns/472 exercise-competency tags/53
exercise-grammar-pattern tags), corrected the course title, and left the fixture's learner data
intact and correctly repointed: the week-2 `lesson_progress` row still referenced the same lesson
id (now "Part 1 of 2"), with its original score and `completed` status preserved; the two
`exercise_attempts` on exercises the split moved now correctly showed the new "Part 2" lesson's id,
tracked throughout by their unchanged `exercise_id`; the flashcard's vocabulary row, never moved by
the split, was untouched. A second call against the now-transitioned fixture again produced
identical counts. Full suite re-verified after both the migration and the `seed.sql` guard fix:
fresh `npx supabase db reset`, `npm run test` -- 159/159 passing. Nothing in this section was run
against the hosted project.

## A second gap in the same migration: `apply_curriculum_transition()` was callable by any client, not just a human running raw SQL (found 2026-12-21, during release stabilization)

**What was found (self-discovered, by directly re-checking Postgres permissions rather than
trusting the migration file's own comment):** the section above, and `00041`'s own trailing
comment, describe `revoke execute on function public.apply_curriculum_transition() from public;`
as restricting this curriculum-mutating function to "a human running raw SQL, once, by hand." That
revoke does not actually do that. Supabase's own Postgres setup grants `EXECUTE` on every new
`public`-schema function to `anon`, `authenticated`, and `service_role` *individually* at creation
time -- a Supabase-specific mechanism separate from the standard Postgres `PUBLIC` grant that
`revoke ... from public` undoes. Confirmed directly: `select has_function_privilege('anon',
'public.apply_curriculum_transition()', 'execute')` (and the same for `authenticated`/
`service_role`) all returned `true` against a database with only `00041` applied -- meaning any
signed-in, or even anonymous, client could have called `.rpc('apply_curriculum_transition')`
directly and mutated the curriculum, bypassing the intended "one deliberate manual step" model
entirely.

**What changed:** `supabase/migrations/00042_curriculum_transition_execute_hardening.sql` adds
`revoke execute on function public.apply_curriculum_transition() from public, anon, authenticated,
service_role;` -- the explicit multi-role form already used elsewhere in this codebase (`00035`'s
`recompute_competency_progress_for()`, `00039`'s `filter_information_gap_content()`), which this
one migration simply hadn't followed. Re-verified after a fresh `npx supabase db reset`: all three
roles now return `false`; `postgres` (superuser) still returns `true`, matching the intended
invocation model. Did **not** expand scope to audit every other `revoke execute ... from public`
in the codebase for the same mistake (checked via `grep -n "revoke execute"` that no other instance
repeats it -- every other one already lists `anon`/`authenticated` explicitly, or is a
trigger-only function where a missing revoke would be inert) per this pass's explicit "no
additional redesign" constraint; noted here for completeness rather than silently expanded.

**Verification:** idempotency and historical-learner-data preservation (the properties verified
above for `00041` alone) were independently re-confirmed with `00042` applied, using a freshly
rebuilt fixture (a real signed-in user via this project's own integration-test helpers, real
`exercise_attempts` and `complete_lesson` RPC calls, a `flashcards`/`flashcard_reviews` pair) on a
database reverted to the faithful pre-redesign shape described above -- same row counts, same
learner-data preservation, same re-application safety as previously verified. Full suite re-verified
clean: `npx supabase db reset && npm run test` -- 169/169 passing (run twice, no flakes). Nothing
in this section was run against the hosted project; see docs/RELEASE_CHECKLIST.md section B for
why `00042` must be deployed together with (or before) `00041` there.

## Authentication/account-management completeness pass, planner remediation, dead-code removal, and documentation reconciliation (2026-12-21)

Per the user's explicit 9-item continuation ("Complete authentication, invitation and
account-management verification" first, then the planner, then the remaining interface/
documentation work, in that order), reviewed each area against the already-extensive prior work
rather than assuming either "already done" or "needs a rebuild":

**Authentication/invitation/account-management:** signup (private-beta gating, anti-enumeration
handling), login, forgot/reset-password, in-app password change (with re-auth), data export,
account deletion (with confirmation), and the admin invitations tab (send/resend/revoke/copy-link,
admin-only route guard) were all read end to end and found already solid, consistent with the
prior sessions' own "beta-readiness audit" work. One genuine, concrete gap found: **no way to
change the account email at all.** Added a "Email" card to Settings, mirroring the existing
Password card's security pattern (current-password re-verification before the change). Initially
assumed, from `supabase/config.toml`'s `enable_confirmations = false`, that local dev would change
the address immediately -- E2E testing against the real local stack disproved that: Mailpit showed
a genuine "Confirm your new email address" message was sent, and the address stayed unchanged
until that link was clicked, confirming `enable_confirmations` governs signup confirmation only,
not email changes, so local dev behaves the same as the hosted project here. Corrected the comments
in `src/app/(app)/settings/page.js` and rewrote the E2E test to follow the real confirmation link
via Mailpit (the same pattern as `password-reset.spec.js` and `admin.spec.js`'s invitation test)
rather than asserting an immediate change; the `data.user?.email === requested` comparison in the
code is kept only as a defensive fallback for a config that does skip confirmation, since no such
config is actually in use anywhere in this project. New E2E coverage
(`tests/e2e/settings-account.spec.js`) confirms the old email stops logging in and the new one
works, end to end through the real confirmation link, under this project's local stack; the same
flow against the hosted project's own mailer is not yet exercised (tracked in
docs/RELEASE_CHECKLIST.md section B.5, since it needs a real inbox).

**Planner improvements:** prerequisite-aware recommendation already existed
(`lessonsAlreadyCoveredElsewhere` in `src/lib/planner.js`, from an earlier pass). Two items from
the brief were genuinely missing: (1) *automatic targeted remediation* -- `getWeakGrammarPatterns`
existed but was only ever surfaced on the Progress page, which a learner has to go looking for; a
learner's top 3 recurring (2+ unresolved mistakes) grammar patterns are now also surfaced on the
dashboard itself, with a direct link into the practice queue, and that same practice queue
(`loadDueFlashcards`, `src/lib/queries/vocabulary.js`) now reorders a recurring pattern's flashcard
to the front regardless of its own due date, so a short review session hits what matters most
first. (2) *time-appropriate activity selection* -- the existing "how much time do you have right
now?" picker (from an earlier "Available time" pass) now defaults from the learner's own stated
`available_minutes_per_day` preference instead of starting blank every session, and its
short-on-time recommendation names the specific recurring pattern(s) a flashcard review would
prioritize, instead of a generic "review your flashcards instead." Deliberately did not attempt to
sub-split lesson *content* by time budget -- lessons are already resumable mid-session (confirmed:
`previousResponse`-based resume in `src/app/(app)/learn/page.js`), so forcing a time-based split
would fight that existing, working design rather than improve on it. New integration test coverage
added to `tests/integration/grammar-pattern-retention.test.js` (now 7 tests, up from 5): the
recurring-threshold gate on the dashboard's remediation list, and the flashcard-queue reordering,
each verified against a real local Supabase instance.

**A real, reproducible E2E flake investigated to a confirmed root cause, not just silenced:**
`tests/e2e/lesson-completion.spec.js`'s retry test intermittently timed out on `mobile-viewport`
only (never `chromium-desktop`). Investigated directly rather than guessed at: instrumented a real
browser with console/network/pageerror logging and ran the exact walkthrough repeatedly in
isolation (4/4 passing) and after a full dev-server + database restart (still occasionally failing,
including on the very first run after a clean restart) -- rules out "long-session accumulation" as
the sole cause and points at Next.js dev-mode's per-route cold-compile/general latency variance,
which has no equivalent in the prebuilt production static export. Every observed timeout's page
snapshot showed the feature working correctly (the lesson-results view fully, correctly rendered,
or every exercise's graded/self-assessed alert present) -- confirming this is not a correctness
bug. Made one genuine, independent quality improvement along the way regardless (exercise
completion writes in `src/app/(app)/learn/page.js` are now serialized per lesson session via a
promise-chain ref, rather than potentially firing many concurrent Supabase round-trips when
exercises are submitted in rapid succession -- reduces real connection-pool pressure and guarantees
attempts are recorded in actual submission order), then applied the honest fix for the remaining
dev-mode timing variance: `test.slow()` (Playwright's own 3x-timeout idiom) on both this test and
`accessibility.spec.js`'s equivalent full-walkthrough test, which showed the identical failure
pattern once, confirming this is a shared characteristic of any full-lesson-walkthrough test landing
late in a long sequential dev-mode run, not something specific to the retry test itself.

**Dead code removed (item 7, "remove obsolete active learning mechanisms" -- the one genuine
instance found, not an "active learning mechanism" exactly but the right spirit):**
`src/lib/queries/admin.js`'s `inviteToBeta()` export, superseded by `sendBetaInvitation()` when the
admin UI needed to actually send mail, confirmed (via repo-wide search) to have zero remaining
importers in either app or test code before removal. The RPC it wrapped (`invite_to_beta`) is
unaffected and still called by the `send-beta-invitation` Edge Function internally and by
`tests/integration/beta-invitations.test.js` directly.

**Documentation reconciliation:** `docs/CURRICULUM.md` still described the pre-redesign 16-week,
one-lesson-per-week plan (a tracked open item in `docs/IMPLEMENTATION_CHECKLIST.md`) -- corrected
in place (superseded claims marked as such, not silently rewritten) and given a new dated section
consolidating the competency framework/grammar-pattern/two-lesson-split/week-17/new-assessment
additions in one place. `docs/ROADMAP.md`'s content-roadmap section had the identical staleness
(claimed weeks 7-16 were empty placeholders) plus a separate, unrelated staleness (claimed no
hosted Supabase project existed, when `docs/DEPLOYMENT_CHECKLIST.md` already documented one going
live on 2026-12-19) -- both corrected. The public landing page (`src/app/page.js`) had the same
"six published lessons, ten more on the roadmap" claim baked into its marketing copy, now
inaccurate by a wide margin -- corrected to describe the curriculum qualitatively (mastery-gated,
complete A1) rather than with a number likely to go stale again. Wrote the two previously-tracked,
not-yet-written documents: `docs/RELEASE_CHECKLIST.md` (a consolidated release checklist specific
to this redesign, distinct from the infrastructure-focused `docs/DEPLOYMENT_CHECKLIST.md`) and
`docs/A2_B2_ROADMAP.md` (a thematic planning outline only, explicitly not lesson content, per the
standing original-content-only and no-placeholder-content rules).

**Verified:** fresh `npx supabase db reset`, `npm run test` -- 161/161 passing; `npx eslint .`
clean; full `npm run test:e2e` re-run after the `test.slow()` fix. Nothing in this pass touched the
hosted project.

## Class-scale registration: configurable modes, reusable links, and branded auth emails (2026-12-21)

Per the user's explicit request: the individual-email-invitation system (`00015_beta_invitations.sql`)
does not scale to inviting a whole class one address at a time. `00043_registration_modes.sql`
adds two more admin-selectable registration paths that coexist with it rather than replacing it:

- `invite_only` -- today's exact behaviour, unchanged.
- `link` (new default) -- the allow-list above, **plus** any signup carrying a valid, unexpired,
  unrevoked, not-yet-exhausted registration-link token.
- `open` -- no gate at all.

**The allow-list is checked first, unconditionally, in every mode except `open`** -- every
already-pending or already-accepted individual invitation, and every existing E2E/integration test
fixture (`inviteToBeta()`, `createSignedInUser()`), keeps working completely unchanged regardless
of which mode is active, confirmed by running the full pre-existing suite unmodified alongside the
new tests. The real enforcement, as with the original beta gate, is entirely inside
`handle_new_user()` -- a trigger on `auth.users`, fires in the same transaction as account
creation, regardless of which client called `signUp()`. `registration_settings` (an admin-only
singleton row) holds the active mode; `registration_links` holds one row per admin-generated link
(a random token, a label, optional expiry, optional max-use count, and a `use_count` the trigger
increments under `for update` locking, the same pattern `00015` already used for `beta_invitations`,
so two concurrent signups one use away from a link's limit can never both succeed). Both tables are
admin-only on every policy and grant; the two pre-authenticated reads a signup page genuinely needs
(`get_registration_mode()`, `validate_registration_link()`) are the first functions in this
codebase ever granted to `anon`, and are read-only, `SECURITY DEFINER`, UX pre-checks only -- never
the actual boundary (see docs/ARCHITECTURE.md's "Who may register at all").

**A real bug found and fixed during this pass, by direct `psql` testing before trusting the
migration at all:** the first draft of `handle_new_user()`'s rewrite tested `if invite is not null`
to decide whether a matching allow-list row existed, and that branch was never taken even for a
row that unquestionably existed and was visible in the same transaction -- a classic SQL
composite-row NULL-semantics gotcha (`beta_invitations` has some nullable columns, e.g. `note`,
`accepted_at`; for a row with mixed nullness, **both** `IS NULL` and `IS NOT NULL` evaluate false).
Fixed by testing only the negative form (`if invite is null`), matching the pattern `00015`'s
original trigger already used. 10 direct-SQL scenarios (both branches of all three modes, token
validity/expiry/revocation/exhaustion, the max-uses exact boundary, and all 6 new RPCs as both an
admin and a non-admin) were run and passed before any client code was written against it.

**A second real bug, found only once the automated test suite included a test that mutates the new
global singleton row:** `registration_settings` has exactly one row, shared by the whole database
-- the first integration test ever to change it, run alongside every other integration test file
(which Vitest runs concurrently, each in its own worker process, against the same local database),
intermittently left the live mode on `"open"` for the rest of the suite's run whenever its own
cleanup step ran after another file's signup assertion already needed the default allow-list gate
back. Reproduced twice via a full suite run (first clean, then two unrelated-looking
`beta-invitations.test.js` failures), root-caused by direct inspection of the live
`registration_settings` row mid-investigation, and fixed by having every test that changes the mode
restore it immediately within its own test body (not deferred to the file's `afterAll`), shrinking
the shared-state exposure window to a single HTTP round trip instead of the rest of the file's
runtime. Confirmed by four consecutive clean full-suite runs afterward.

**Branded auth emails:** five HTML templates (`supabase/templates/`) for confirmation, individual
invitation, password reset, email-address change, and (mapped from "account security
notifications," since Supabase has no literal slot for that) reauthentication, wired via
`supabase/config.toml`. All five verified by actually triggering each one against the local stack
and reading the real captured message back from Mailpit (not just reading the template source) --
including, for the confirmation template specifically, a deliberate temporary
`enable_confirmations = true` + full stack restart to exercise it, then reverted back to this
project's established `false` default and restarted again. See docs/DEPLOYMENT.md's "Branded email
templates and the intended sender identity" for the intended hosted-project sender identity
(`DeutschTogether` / `noreply@deutsch.fayajnakib.com`) and why it is documented, not configured --
no SMTP provider has been set up on the hosted project, per the user's explicit instruction not to
assume one is.

**Verification this pass:** full unit+integration suite, 185/185 (169 pre-existing + 16 new),
across four consecutive clean runs after the race-condition fix above; full E2E suite, 76/76 on
both `chromium-desktop` and `mobile-viewport`, run twice -- once against the dev server, once
against the actual production static export (`npm run build` + `scripts/serve-static.mjs`), per
AGENTS.md/docs/TESTING.md; `npm run lint` and `npm run build` both clean. One real, unrelated UI
regression was found and fixed along the way: a 6th admin tab (`Registration`) no longer fit the
existing `TabsList`'s `inline-flex w-fit` layout at mobile widths, and Playwright caught the actual
consequence -- a tab's position shifting mid-click-animation made a click land on the wrong tab;
fixed by letting the admin page's tab row wrap (`className="h-auto flex-wrap"`) instead of
overflowing. One pre-existing, unrelated flake was also observed once (a Sonner toast caught by
`axe-core` mid fade-out on the lesson exercise page) and confirmed non-reproducible across repeat
runs -- noted here for honesty, not treated as a blocker, since it predates this pass and touches
no file this pass changed.

## Assessment grading is server-authoritative (00051, 2026-12-26)

**Problem found:** the "owner rw" policies on `assessment_attempts` and `assessment_answers` (00007)
let a learner's browser write any answer `score`, any attempt `total_score`/`max_score` and
`status = 'graded'`. It could also keep rewriting answers after submission. Lesson attempts had the
same flaw and were fixed in 00031; assessments never were.

**Fix (`00051_server_authoritative_assessment_grading.sql`)**, following the 00031 pattern. Two
SECURITY INVOKER triggers apply only to Data API roles (`authenticated`, `anon`):

- `grade_assessment_answer()` (before insert/update on answers):
  - It recomputes each auto-graded score from the question's own answer key (index match for
    choices; trimmed, lowercased, whitespace-collapsed match against `accepted` for text, the same
    rule as the client).
  - It clamps self-ratings to `[0, max_score]` and forces `graded_by` to `auto` or `self`.
  - It rejects an answer to a question from another assessment.
  - It rejects any write once the attempt is submitted (replay protection).
  - Admins keep a `graded_by = 'manual'` review path.
- `finalize_assessment_attempt()` (before insert/update on attempts):
  - A new attempt always starts `in_progress` with no scores.
  - On submission the database computes `total_score`, `max_score` and the new
    `auto_score`/`auto_max_score` columns.
  - A submitted attempt is immutable. Submitting again is a no-op, not an error.

What this does and does not establish:

- **Verified by the database:** auto-graded points. The UI shows them separately ("Auto-graded x/y").
- **Not verified:** self-assessed speaking and writing. They stay labelled as the learner's own
  rating and are never presented as checked.
- Assessment results still create **no competency evidence**. Only
  `record_professional_assessment()` (admin) does, as before (00035).
- Historical attempts are not rewritten. Their `auto_score` is null, so the Progress page shows
  the old combined total, labelled "(includes any self-ratings)".
- Backward compatible: older cached clients still send scores and totals; the database overwrites them.
- Covered by `tests/integration/assessment-grading-security.test.js` (real learner sessions).

**Still open (recommended, not a release blocker for a practice app):** learners can read
`assessment_questions.correct_answer` before answering. Proposed follow-up design:
- Revoke column-level SELECT on `correct_answer` from `authenticated`.
- Add a SECURITY DEFINER `get_attempt_review(attempt_id)` that returns answer keys only for the
  caller's own graded attempt.
- Give admins their own read path for editing questions.

The client would no longer grade instantly before submission; the server trigger already does
that work. Acceptance criteria:
- A learner gets a permission error selecting `correct_answer` directly.
- The results screen still shows correct answers after submission.
- Admin question editing still works.
- Existing E2E and integration tests pass.

## Security headers (2026-12-26)

`netlify.toml` now sends these headers on every path (`for = "/*"`):

| Header | Value | Why |
|---|---|---|
| Content-Security-Policy | `default-src 'self'`; `script-src 'self' 'unsafe-inline'`; `style-src 'self' 'unsafe-inline'`; `img-src 'self' data: blob:`; `font-src 'self' data:`; `connect-src 'self' https://*.supabase.co wss://*.supabase.co`; `media-src 'self' blob: data:`; `worker-src 'self'`; `manifest-src 'self'`; `frame-src 'none'`; `frame-ancestors 'none'`; `object-src 'none'`; `base-uri 'self'`; `form-action 'self'` | Blocks scripts, frames and connections to anything except this site and Supabase |
| X-Content-Type-Options | `nosniff` | No MIME sniffing |
| Referrer-Policy | `strict-origin-when-cross-origin` | No full URLs (which can carry lesson IDs) sent to other sites |
| Permissions-Policy | `camera=(), microphone=(), geolocation=(), payment=(), usb=()` | The app uses none of these. Speech synthesis needs no permission |
| X-Frame-Options | `DENY` | Clickjacking protection for older browsers (CSP `frame-ancestors` for current ones) |
| Strict-Transport-Security | `max-age=31536000` | HTTPS only. No `includeSubDomains`/`preload`, so other subdomains of the domain are not affected |

Compromises, and why:

- `script-src 'unsafe-inline'`: each page of the static export embeds inline bootstrap and
  flight-data scripts that differ per page and per build. A static host cannot add per-request
  nonces. A hash-based policy would need a post-build step that writes per-route headers; that is a
  possible later improvement. External script hosts are still blocked, and there is no
  `'unsafe-eval'` (the production bundle does not use `eval`).
- `style-src 'unsafe-inline'`: UI components set inline style attributes.
- `connect-src` allows `*.supabase.co`, not one exact host. **Recommended:** replace it with the
  exact production project host once the Netlify `NEXT_PUBLIC_SUPABASE_URL` value is confirmed.
- Host-injected deploy-preview tooling is not allowed by this policy.

Verification done:
- `scripts/serve-static.mjs` applies these headers when started with `NETLIFY_HEADERS=1`, adding
  the local Supabase origin through `CSP_CONNECT_EXTRA`.
- The complete E2E suite ran under that policy.
- `tests/e2e/stabilization.spec.js` records CSP violations across sign-up, lesson audio,
  dashboard, learn, assessments, progress, vocabulary, grammar and practice, and found none. It
  also proves the detector works by provoking one blocked request.

**This verifies the configuration, not what Netlify actually sends.** After the next deploy,
confirm the live response headers, for example with `curl -sI https://<site>/learn`, and check
the browser console.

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
- **The separate weekly `assessments` self-score field (not a lesson's own exercises) still takes a
  raw 0-to-max number**, not a rubric-criteria checklist. The Beginner Learning Experience
  milestone (2026-12-20) replaced the lesson-exercise 1-5 self-score button with rubric criteria
  (see docs/CURRICULUM.md) but deliberately left `AssessmentAttempt`'s `SelfAssessedQuestion` in
  `src/app/(app)/assessments/page.js` unchanged: its `rubric` column is a single free-text string,
  not a criteria array, so converting it would need a schema change to `assessment_questions`
  itself, judged out of scope for a pass framed around lesson exercises. It is a numeric self-score,
  not "1-5" specifically, and is still clearly labeled self-assessed rather than presented as a
  validated automated grade.

## Test results (actually run, not claimed)

**Unit + integration suite** (`npx vitest run`, run after `npx supabase db reset` against a local
Supabase instance, per AGENTS.md rule 5): uses two independent learner accounts and one account
promoted to admin for every cross-user authorization case, exactly as the brief requires. Last run
(2026-12-19, against the local database with all 19 migrations applied, including the final
pre-launch hardening pass's `00017`-`00019`):

```
Test Files  9 passed (9)
     Tests  54 passed (54)
```

(9 files: `grading`, `planner`, `srs`, `schemas`, `use-async-data`, `rls`, `data-export`,
`assessment-attempt-race`, `beta-invitations`.)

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
13. The invitee can decline an invitation without ever becoming a group member (added this pass).
14. Declining an already-expired invitation is rejected, and the status-expiry flip is confirmed to
    actually persist once `get_invitation_preview` is called -- the exact case that caught the
    real `00009`-era bug described above (added this pass).

Real bugs found and fixed by this exact suite before they shipped (documented in docs/DATABASE.md's
migration history): a group-creation RLS ordering bug and a Postgres 15/18 encoding incompatibility
in token generation (`00011`/`00012`, found before this audit segment), the `user_blocks`
enforcement gap (`00013`) and the assessment-attempt race condition (`00014`, found this audit
segment). This is the intended value of the test suite -- per AGENTS.md rule 5, a red RLS test is
treated as a blocker, never as a reason to loosen a policy.

**End-to-end browser suite** (`npm run test:e2e`, which now runs through a cross-process lock
wrapper, `scripts/run-e2e.mjs`, so two invocations can never corrupt each other by sharing one dev
server -- see docs/TESTING.md): 34/34 passing on both `chromium-desktop` and `mobile-viewport`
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

No penetration test, fuzzing, or third-party security audit has been performed. A hosted Supabase
project is now live at `https://deutsch.fayajnakib.com` with a first real learner signed in (per
the user), but **nothing in this document has been verified against it directly** -- this
assistant has not queried or modified it at any point, and every result above, including this
pass's `00017`-`00019` and the function-EXECUTE audit, is from a local Supabase instance
(`npx supabase start`) only. The now-live project has never had the full automated test suite run
against it (by design -- those suites are destructive and must never target production, per this
and every prior pass's standing constraint) and has never had this pass's two new migrations'
actual effect confirmed against its real data, only against local data shaped to match its
defaults. Before relying further on this pass's findings in production: run
`docs/ACCEPTANCE_TESTING.md`'s full by-hand checklist against the real site at least once, and
confirm via the Supabase dashboard (not a live query) that migrations `00017`-`00019` actually
applied cleanly through the automatic GitHub-triggered deploy, the same way `00016`'s application
should already have been confirmed before this pass began.
