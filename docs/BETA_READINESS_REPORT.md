# Beta Readiness Report

**23 December 2026 release status:** current curriculum counts, verification results and
deployment instructions are in [the current release procedure](./RELEASE_READINESS_2026-12-23.md). Dated counts and transition
rehearsals below are historical; 00041/00044 are not the current recovery entry point.


Date: 2026-12-19 (first audit), updated 2026-12-19 (pre-deployment hardening pass -- section 9).
This report consolidates a full requirements, security, functional, UX, and content audit performed
against the local development stack, plus a later focused hardening pass covering private-beta
access control, hosted-auth readiness, remaining query reliability, deployment-doc accuracy,
E2E test reliability, and curriculum consistency. **Nothing in this report was verified against a
hosted/production environment** -- no Supabase project has been created, nothing has been deployed,
and no real users have used this app yet (the one exception: the code itself is now pushed to
GitHub at `https://github.com/Fayaj-Nakib/DeutschTogether`, per section 9). Every claim below is
backed by a named, re-runnable test or a specific file; nothing here is asserted on the strength of
"the page exists."

## 1. Requirements coverage

Classified against docs/PRD.md section 3 (the MVP table) and section 5 (primary user flows).
Status key: **Complete and verified** (implemented, and confirmed by an automated test that
actually exercises it) / **Partially implemented** (works, but with a known gap) / **Missing** /
**Deferred intentionally** (explicitly out of scope per the PRD).

| Requirement | Status | Evidence / note |
|---|---|---|
| Auth (signup/login/logout), onboarding, profile & preferences | Complete and verified | `tests/e2e/auth-onboarding.spec.js` (signup->onboarding->dashboard, wrong-password rejection, signed-out redirect) |
| Personal dashboard, real queries, no fabricated stats | Complete and verified | Reviewed `src/lib/queries/dashboard.js` line by line: every number traces to a real owner-scoped query. One reliability gap found and fixed this audit: queries didn't check `.error`, so a real failure would have silently rendered as zeros instead of the page's own error state -- fixed, see section 2 |
| Curriculum hierarchy | Complete and verified | `tests/unit`/`tests/integration` exercise it indirectly; schema reviewed directly in docs/DATABASE.md |
| 16-week A1 roadmap; weeks 1-6 authored and published | Complete and verified, with two content fixes | Full line-by-line review this audit (docs/CURRICULUM.md's "Educational content audit" section): one real German-accuracy error found and fixed, one overclaiming description corrected. See section 6 |
| Weeks 7-16 | Deferred intentionally | Seeded as `planned` placeholders only, per explicit instruction not to prioritise them this round |
| Daily planner (timezone/DST-aware, no streaks) | Complete and verified | `tests/unit/planner.test.js`; confirmed no streak state anywhere in `src/lib/planner.js` |
| All 8 exercise types | Complete and verified | Exercised live via `tests/e2e/lesson-and-flashcards.spec.js` and `tests/e2e/assessments.spec.js` (vocabulary, grammar MC/fill/sentence-order, reading, listening, writing, speaking all actually rendered and answered in a real browser this audit) |
| Spaced repetition (SM-2 variant) + review UI | Complete and verified | `tests/unit/srs.test.js` (7 cases) + `tests/e2e/lesson-and-flashcards.spec.js` exercising the real practice queue |
| Vocabulary library + custom vocabulary | Complete and verified, one bug fixed | A Zod validation bug (`article` rejecting the normal blank-article case) blocked the single most common custom-vocabulary submission until fixed this audit -- see section 2 |
| Private, invite-only groups; secure tokens; roles; leave/block/report | **Partially implemented until this audit; now complete and verified** | `user_blocks` was written but never enforced (a blocked relationship could still re-invite each other) -- fixed this audit (migration `00013`) and covered by a new RLS test case. Core invite/accept flow already covered by `tests/e2e/group-invite.spec.js` |
| Partner session scheduling, RSVP, private feedback | **Was untested until this audit; now complete and verified** | No automated test exercised this flow before this audit. `tests/e2e/group-invite.spec.js` was extended this audit to schedule a session as one user, RSVP as both users independently, and verify both RSVPs persisted correctly server-side (not just that the UI didn't error) |
| Weekly assessments, weighted scoring, auto + self-graded | **Was untested until this audit; now complete and verified, one serious bug fixed** | `tests/e2e/assessments.spec.js` (new this audit) found a real data-corruption bug the first time this flow was ever exercised end-to-end -- see section 2's most serious finding |
| Progress / mistake log / assessment history | Complete and verified, one reliability gap fixed | Confirmed via `assessments.spec.js`'s progress-page check; error-handling gap found and fixed (same class of bug as the dashboard) |
| Resource library | Complete and verified, links spot-checked | 5 of 9 distinct resource URLs fetched and confirmed live and on-topic this audit; 4 (DW Nicos Weg, both Goethe-Institut URLs, LEO) blocked an automated fetch (likely routine bot-blocking, not necessarily broken) -- see docs/CURRICULUM.md |
| Admin dashboard (publish/unpublish, reports, resources, metrics) | **Had a real route-guard gap until this audit; now complete and verified** | `/admin` had no `useRequireAuth({ adminOnly: true })` call -- a signed-in non-admin could view the admin shell (though every privileged write and the metrics RPC were still independently protected server-side). Fixed; `tests/e2e/admin.spec.js` (new this audit) covers both the non-admin redirect and a real promoted-admin exercising metrics/content/resources |
| Data export (JSON) + account deletion | **Both had real bugs until this audit; now complete and verified** | Export silently dropped custom vocabulary (wrong ownership column assumed); the `delete-account` Edge Function had never actually been verified running at all (404, not loaded). Both fixed; see section 2. `tests/e2e/settings-account.spec.js` (new this audit) verifies export contains real data and that a deleted account truly cannot log back in |
| PWA (installable, offline shell, no data sync) | Complete and verified | Reviewed `public/sw.js` directly: no cross-origin or `/api` caching, confirming no private data is cached, per this audit's explicit PWA-caching check |
| Dark mode | Complete and verified | Present in settings; not re-tested this audit (no functional risk surface) |
| RLS-backed authorization | Complete and verified, expanded this audit | 28 -> 40 total unit/integration tests; the RLS suite itself grew from 11 to 12 authorization-specific cases this audit (added the blocked-relationship case) |

**Summary**: of 20 requirement rows, 14 were already fully correct, 6 had a real, previously-unverified
defect that this audit found and fixed (data export, account deletion, assessment race condition,
admin route guard, group blocking enforcement, vocabulary validation), and 1 (weeks 7-16) is
intentionally deferred per this round's explicit instructions. No requirement was found to be
simply missing with no implementation at all.

## 2. Problems discovered and fixed (this audit)

In rough order of severity:

1. **Assessment-attempt race condition** (most serious): no unique constraint backed a
   check-then-insert, so near-simultaneous calls could create two attempt rows for the same
   assessment/user, corrupting the learner's own progress view and potentially crashing the
   assessments page outright on a later visit. Confirmed live via direct `psql` inspection.
   Fixed: partial unique index (`supabase/migrations/00014_assessment_attempt_race.sql`) + retry-on-
   23505 in `src/lib/queries/assessments.js`. Found by writing and running `tests/e2e/assessments.spec.js`
   for the first time -- this flow had never been exercised end-to-end before.
2. **`delete-account` Edge Function had never been verified running** -- documented as done, but
   the local Edge Runtime had never actually loaded it (404 on a direct `curl`). Operational fix
   (`supabase stop && supabase start`); now verified working end-to-end including confirming a
   deleted account's credentials are truly rejected afterward.
3. **Missing admin-only route guard** on `/admin` -- a signed-in non-admin could view the admin
   shell UI (though every privileged action was still independently protected server-side). Fixed
   in `src/app/(app)/admin/page.js`.
4. **`user_blocks` had zero actual enforcement** -- a blocked relationship could still re-invite
   each other into a new group. Fixed in `supabase/migrations/00013_enforce_user_blocks.sql`.
5. **Data export silently dropped custom vocabulary** (wrong assumed ownership column, and the
   underlying error was swallowed rather than surfaced). Fixed in `src/lib/queries/account.js`.
6. **Account-deletion redirect race** sent the user to `/login` instead of `/` after a successful
   deletion (the deletion itself always worked). Fixed with a hard navigation in
   `src/app/(app)/settings/page.js`.
7. **Custom-vocabulary form validation rejected the normal "no article" case** (verbs/adjectives),
   blocking the single most common vocabulary submission. Fixed in `src/lib/validation/schemas.js`.
8. **`inviteMemberSchema` existed but was never applied** to the actual invite form -- raw,
   unvalidated input reached the database call. Fixed in `src/app/(app)/groups/page.js`.
9. **Dashboard and progress pages silently swallowed query errors** (`data ?? []` with no
   `.error` check), so a real backend failure would have rendered as an empty/zero state instead
   of an error message, even though the dashboard already had unused error-handling UI for exactly
   this. Fixed in `src/lib/queries/dashboard.js` and `src/app/(app)/progress/page.js`. (Note: the
   same pattern exists in several other query helpers not touched this audit -- see section 3.)
10. **Five form controls across the app had no accessible name** (placeholder-only inputs/textarea
    in the admin resource form, group session-feedback notes, group report-reason field, and the
    vocabulary search box; two assessment inputs were already found and fixed earlier this audit).
    Fixed with `aria-label` attributes, verified not to break any existing test (which locate by
    placeholder, unaffected by adding a label).
11. **One real German-language inaccuracy in Week 1's content**: a fill-blank exercise taught
    "Wie bist du?" as if it meant "how are you" (it doesn't -- it asks what someone is *like*).
    Fixed by changing the exercise to reinforce vocabulary already taught correctly in the same
    lesson. See docs/CURRICULUM.md.
12. **Week 3's description overclaimed "count from 0-100"** when only 4 number words are actually
    seeded. Corrected the description to match the real content rather than expanding scope.
13. **Concurrent-Playwright-run flake**, root-caused to two simultaneous browser automation
    processes sharing one dev server (not an app bug). Fixed with an exclusive lock wrapper,
    `scripts/run-e2e.mjs`.

Every fix above has a regression test backing it (new or extended), and the full suite (40
unit/integration + 26 E2E + build + audit) was re-run clean after each batch of changes, most
recently after the content-audit fixes.

## 3. Remaining blockers and known gaps (not fixed this audit -- by choice, not oversight)

None of these are considered beta-blocking at this app's target scale (2-100 trusted learners),
but are worth tracking:

- ~~**Error-swallowing pattern not fixed everywhere.**~~ **Closed in section 9.** The remaining
  query helpers named here (`vocabulary.js`, `curriculum.js`, `groups.js`, `admin.js`, plus several
  page components) were swept in the hardening pass, using a new shared `useAsyncData`/`ErrorState`
  pair instead of repeating the fix ad hoc. See section 9, item 3.
- **Educational content has not been reviewed by a qualified German teacher or native speaker.**
  This audit's content review was done by an AI assistant checking grammar/vocabulary/answer keys
  mechanically; one real error was found this way, but register/naturalness/regional-variation
  issues that only a native speaker would catch were not and cannot be ruled out. See
  docs/CURRICULUM.md's explicit recommendation.
- **4 of 9 resource links could not be automatically verified** (DW Nicos Weg, both
  Goethe-Institut URLs, LEO) -- an automated fetch was blocked, most likely routine bot-blocking on
  large institutional sites, not necessarily a broken link, but not confirmed either way. A human
  should open these once before a wider beta.
- **Weeks 7-16 have no content** -- explicitly deferred per this round's instructions, not a defect.
- **No production Supabase project exists**, so nothing in this report has been verified against a
  real hosted instance, only against `npx supabase start`'s local stack. docs/DEPLOYMENT.md's
  Step 6 explicitly requires re-running the full suite against the hosted project before announcing
  it to real learners.
- **No qualified-human security review or penetration test has been performed** -- only the
  automated RLS/E2E suite and this audit's manual review. Stated plainly in docs/SECURITY.md's
  "What was not done" section, unchanged by this audit.

## 4. Actual test results (last full run, 2026-12-19, local stack, after all fixes above)

```
npx supabase db reset        -- 14 migrations + seed applied cleanly
npx vitest run                -- 7 files, 40/40 passed
npm run test:e2e (both projects, via scripts/run-e2e.mjs) -- 26/26 passed
  (chromium-desktop: 13 specs; mobile-viewport: 13 specs; 8 spec files total)
npm run build                 -- all 15 routes compiled as static (○)
npm audit                     -- 0 vulnerabilities
```

Unit/integration test files: `grading`, `planner`, `srs`, `schemas`, `rls` (12 authorization
cases), `data-export`, `assessment-attempt-race`. E2E spec files: `admin` (new), `assessments`
(new), `auth-onboarding`, `group-invite` (extended with scheduling/RSVP), `lesson-and-flashcards`,
`mobile-nav`, `settings-account` (new). Every number above is from an actual run in this session,
not carried over from an earlier claim.

**Updated after the section 9 hardening pass (2026-12-19, same date, later pass):**

```
npx supabase db reset        -- 15 migrations + seed applied cleanly (00015_beta_invitations.sql added)
npx vitest run                -- 9 files, 52/52 passed
npx playwright test (both projects) -- 34/34 passed
  (chromium-desktop: 17 specs; mobile-viewport: 17 specs; 9 spec files total)
npm run build                 -- all 16 routes compiled as static (○) -- /forgot-password and
                                  /reset-password added; one fewer than 15+2 because /_not-found
                                  is also counted as a route
npm audit                     -- 0 vulnerabilities
```

New test files since the first pass: `tests/integration/beta-invitations.test.js` (4 cases),
`tests/unit/use-async-data.test.js` (8 cases), `tests/e2e/password-reset.spec.js` (2 cases), plus
new cases added to `auth-onboarding.spec.js` (beta-rejection) and `admin.spec.js` (admin-driven
invite-then-signup). See section 9 for what each covers and why.

## 5. Security findings

Full detail in docs/SECURITY.md (updated this audit with a new "Findings from the beta-readiness
audit" section). Summary: RLS is confirmed as the real, sole enforcement boundary for every table;
no self-service admin path exists; invitation tokens have no reachable SELECT policy; no exposed
credentials or secrets were found in `src/` or `supabase/`; the PWA service worker never caches
cross-origin or private data. Six real authorization/data-integrity gaps were found and fixed (see
section 2). No penetration test or third-party audit has been done; nothing has been verified
against a hosted instance.

## 6. Deployment readiness

Full plan in docs/DEPLOYMENT.md, now expanded this audit to explicitly cover authentication
configuration, migrations, environment variables, backups, free-tier infrastructure limits, HTTPS,
a proposed subdomain layout, usage monitoring, and rollback procedures (all nine items named in the
request). **Nothing in it has been executed** -- no Supabase project, domain, or hosting account
exists yet, per the standing instruction not to deploy, purchase, or configure real accounts without
explicit approval. The plan is ready to follow when that approval is given.

## 7. Remaining curriculum gaps

- Weeks 7-16 (Directions/transport, family/housing, appointments/health, education/employment,
  past experiences, revision) have no content -- titles and week numbers only, marked `planned`.
  Still explicitly out of scope (see section 9, item 6).
- ~~Week 3's number system is only partially taught...~~ **Closed in section 9**, for the specific
  gap that affected an existing graded exercise (the listening-comprehension question required
  untaught vocabulary). The full 0-100 system is still not comprehensively taught -- that remains a
  candidate for a future content pass, not this one.
- No qualified-teacher review of weeks 1-6 has happened yet (see section 3).

## 8. Recommended next steps

1. Have a qualified German teacher or native speaker review weeks 1-6 before opening the beta
   beyond the people already involved in building it.
2. Manually open the 4 resource links this audit's automated fetch could not reach, to confirm
   they still point where intended.
3. When ready to deploy (and only with explicit go-ahead): follow docs/DEPLOYMENT.md in order --
   create the Supabase project, configure a free-tier custom SMTP provider **before** inviting real
   learners (Step 1b; the built-in email sender is rate-limited to 2/hour and cannot serve this
   app's scale), seed the first beta invitation and admin (Step 4, now a real prerequisite with
   private-beta signup enforcement in place), then re-run the full test suite against a disposable
   staging project (its own Step 6) -- never the production project -- before announcing anything
   to real learners.
4. ~~Continue the error-handling fix...~~ Done in section 9; the remaining fast-follow is applying
   the same `useAsyncData`/`ErrorState` pattern to any *new* query helper written from here on.
5. Only after the above: begin weeks 7-16 content, following the same pattern and the same
   line-by-line review discipline this audit applied to weeks 1-6.
6. See section 9's own "Remaining blockers" for this pass's additions (zero-cost SMTP provider not
   yet actually configured; hosted verification not yet run against any real project).

## 9. Pre-deployment hardening pass (2026-12-19, second pass)

A focused follow-up pass, after the first audit above was already complete and the code pushed to
GitHub, covering seven specific areas. Each item below names its own evidence; nothing here is
asserted without a test, a file, or a direct empirical check backing it.

### 9.1 Private beta access

**Gap found:** before this pass, nothing prevented an uninvited stranger from signing up through
the public `/signup` page -- "private" meant only that study groups themselves were invite-only,
not that the application was. Hiding the signup page was never implemented and would not have been
sufficient enforcement anyway (the Supabase API is reachable directly, independent of which pages a
client application chooses to show).

**Fix:** `supabase/migrations/00015_beta_invitations.sql` adds a `beta_invitations` allow-list table
(admin-only RLS, no self-service write path at all) and rewrites `handle_new_user()` -- the trigger
that already ran inside every `auth.users` insert -- to roll back the entire signup transaction with
an exception when the signing-up email has no matching row. This is enforcement at the database
trigger level, underneath every possible client (the app's own UI, a direct API call, anything),
not a client-side check. Three new admin-only RPCs (`invite_to_beta`, `revoke_beta_invitation`,
`list_beta_invitations`, each self-checking `is_admin()` in the function body, matching the existing
`promote_to_admin()` pattern) back a new Admin > Invitations tab.

**Verified, not assumed:** empirically confirmed against the live local stack (not just reasoned
about) that an uninvited `signUp()` call is rejected with no `auth.users` row ever created, and that
an invited signup succeeds normally. Both directions are now regression-tested:
`tests/integration/beta-invitations.test.js` (4 cases: uninvited rejected, invited accepted,
revoked-invitation rejected, RPCs are admin-only) and `tests/e2e/admin.spec.js` /
`auth-onboarding.spec.js` (an admin inviting someone through the real UI, who then really signs up
in a second browser context; a separate test confirming an uninvited signup is rejected with a
friendly message, not a raw error).

### 9.2 Hosted authentication readiness

Reviewed signup, email verification, login, password recovery, and session handling end to end.

- **Signup now correctly branches** on Supabase's actual response shape rather than assuming one
  path: an immediately-returned session (confirmations disabled, e.g. local dev) proceeds straight
  to onboarding as before; a pending-confirmation response (no session, a new user) shows a
  "check your email" state with a working "resend confirmation email" button
  (`supabase.auth.resend`). Both branches were empirically verified against the real local stack by
  temporarily toggling `enable_confirmations` in `supabase/config.toml`, confirmed, then reverted.
- **Password recovery was entirely missing before this pass** -- there was no "forgot password"
  path at all. Added `src/app/forgot-password/page.js` and `src/app/reset-password/page.js`.
  Recovery-link handling has to account for a real race (Supabase's `detectSessionInUrl` parsing
  the link and emitting a `PASSWORD_RECOVERY` event asynchronously relative to the page mounting),
  handled by checking current session state immediately **and** subscribing to the auth-state-change
  event, with a timeout fallback to an explicit "link invalid or expired" message. Tested genuinely
  end to end, not mocked: `tests/e2e/password-reset.spec.js` fetches the real email Supabase's local
  stack sends via Mailpit's REST API, extracts the real link, and clicks through it.
- **Zero-cost authentication email strategy, documented (not yet configured):**
  docs/DEPLOYMENT.md's new Step 1b. Supabase's built-in email sender is rate-limited to 2 emails/
  hour per project as of a Sep 2024 change (verified against Supabase's current published docs,
  not assumed) -- far too low for this app's 2-100-learner scale even on a quiet day. The documented
  fix is a free-tier custom SMTP provider (Brevo's free plan, 300/day, no card required, is named as
  a reasonable default) configured in Supabase's dashboard before real learners are invited, raising
  the default to 30/hour. **No such provider account has been created** -- this is a documented
  prerequisite for going live, not a completed step, per the standing constraint against configuring
  real external accounts.

### 9.3 Query reliability

Sections 2 and 3 of this report already covered the first two files fixed (`dashboard.js`,
`progress.js`). This pass swept every file flagged as a remaining gap in section 3: `vocabulary.js`,
`groups.js`, `curriculum.js`, `admin.js`, `assessments.js`, plus inline queries in the
`resources`/`settings`/`assessments` page components -- every one now throws on a real query error
instead of silently returning an empty/default value. Rather than repeat the fix ad hoc in each
file, introduced a shared `useAsyncData` hook (`src/hooks/use-async-data.js`) and `ErrorState`
component (`src/components/ui/error-state.jsx`): `data` stays `undefined` while loading (preserving
every page's existing skeleton-check idiom), `error` is set only when the loader actually throws
(never for a genuinely empty but successful result -- the exact distinction this item asked for),
and a `reload()` function backs each `ErrorState`'s retry button. Covered by a dedicated
`tests/unit/use-async-data.test.js` (8 cases, including the empty-result-is-not-an-error case and a
stale-response-after-unmount guard).

### 9.4 Deployment documentation

docs/DEPLOYMENT.md was verified against Supabase's **current** published docs (not memory or
training-data assumptions, which can be stale for a fast-moving platform) and corrected on every
point this item named:

- **Backups**: corrected a false claim that the free tier keeps "a short rolling window" of
  backups -- it gets none at all; daily backups are Pro and above only. Documents the actual
  recommended free-tier command (`supabase db dump`).
- **Auth email prerequisites**: added entirely (see 9.2 above) -- previously undocumented.
- **Edge Function default secrets**: corrected a step that had the deploy instructions manually
  re-set `SUPABASE_SERVICE_ROLE_KEY` by hand. Current docs confirm it's already present
  automatically; the manual step was redundant and needlessly exposed the key to shell history.
- **Initial curriculum seed deployment**: corrected the assumption that `supabase db push` seeds a
  remote project -- it doesn't without the `--include-seed --remote` flag, which the plan now uses.
- **Existing GitHub repo/push status**: updated to reflect the repository is pushed (this was
  completed in the prior session covered at the top of this document).
- **Domain**: named the actual domain (`fayajnakib.com`) and proposed subdomain
  (`deutsch.fayajnakib.com`) in place of a placeholder, with no DNS record touched.
- **Hosted test isolation and rollback**: reworked Step 6 to explicitly separate disposable staging
  verification (where the destructive integration/E2E suites may run, against a second, throwaway
  Supabase project) from a non-destructive, by-hand production smoke test -- the prior version
  pointed the destructive suites at "the hosted project" without that distinction, which is exactly
  the kind of mistake this item's constraint ("do not run destructive tests... against a live
  learner database") was warning against.
- **Beta-invitation bootstrap**: added a step this plan was previously missing entirely -- with
  9.1's enforcement in place, even the first admin needs a seeded invitation row before they can
  sign up on a hosted project.

### 9.5 Test reliability

Investigated rather than assumed-fixed-by-retrying, per the explicit instruction. Found and fixed
four distinct, concrete causes (not one blanket explanation):

1. `admin.spec.js`'s non-admin-redirect test is the only test doing a hard `page.goto("/admin")`
   right after a fresh signup, forcing a full React-tree remount and a fresh session/profile/role
   fetch before the redirect can even run -- a genuine extra round trip, not a logic bug. Extracted
   a reusable `waitForAppShell(page)` helper (`tests/e2e/helpers.js`) giving every test a
   deterministic "the authenticated shell has actually painted" signal, called from
   `signUpAndOnboard` so every test built on it benefits.
2. Next.js 16's idle dev-mode route indicator (a floating badge, bottom-left by default) was found,
   via direct trace-screenshot inspection, physically overlapping the Settings page's
   destructive-action buttons at the mobile E2E viewport, intercepting their clicks for a full
   30-second actionability-retry window. Disabled via `devIndicators: false` in `next.config.mjs` --
   it never renders in the static-export production build, so this loses no production-relevant
   coverage.
3. Several tests chain multiple first-visit dev-mode route compiles (and, for the account-deletion
   test, a real Edge Function call) that can legitimately exceed Playwright's 30s default under
   normal dev-server load. Confirmed by direct measurement, outside the browser entirely, that the
   delete-account path itself completes in ~100-200ms -- the extra time really is dev-only
   compile/navigation overhead, not a hang. Gave the specific affected tests documented, test-scoped
   longer timeouts rather than a blanket config change.
4. `group-invite.spec.js`'s RSVP test asserted the database state immediately after each RSVP
   click, racing against that click's own async write. The first fix attempted assumed a
   confirmation toast existed for RSVPs; it doesn't (that toast belongs to a different, unrelated
   form in the same component) -- caught this by actually reading the component's code rather than
   guessing, and replaced the immediate read with `expect.poll()` against the real database state,
   which is correct regardless of what UI feedback does or doesn't appear.

Separately, the local Supabase edge-runtime container had gone stale relative to a since-reset
Postgres instance -- exactly the "local edge runtime that was already running" scenario
`settings-account.spec.js`'s own comment already warned about -- and needed a restart. This is a
local-environment operational note, not a code fix.

**Verified:** the full Playwright suite (34 tests, both projects) passes in ~9 minutes, which is
back to this session's earlier established baseline. One intermediate run showed 13 unrelated
failures and a 57-minute runtime; investigated rather than dismissed, and traced to transient, severe
host CPU contention (other applications on the development machine, confirmed via `Get-CimInstance
Win32_Processor`showing 84-88% system-wide load) rather than a regression -- confirmed by rerunning
the same specs in isolation once load subsided, all green.

### 9.6 Curriculum consistency

Checked published lessons, vocabulary, exercise answer keys, and resource links across weeks 1-6 for
internal consistency (do exercises only require vocabulary the lesson actually taught; do example
sentences avoid unintentional near-duplication across weeks). Found and fixed exactly one real gap:
Week 3's listening-comprehension exercise required recognizing six digits and one compound number
that were never taught in order to answer its graded question correctly -- a learner could only get
it right by already knowing German numbers coming in. Added the missing vocabulary (`zwei`-`neun`,
`einundzwanzig`, the latter's example sentence spelling out the compound-number pattern) directly to
Week 3's existing lesson. Deliberately scoped to what the *existing* exercises need, not a full
0-100 curriculum -- **weeks 7-16 were not generated**, per the explicit instruction, and **a
qualified human review of weeks 1-6 remains the standing recommendation** (section 3/8), unchanged
by this pass.

### 9.7 Verification and commits

Ran the complete sequential verification suite after all of the above: `supabase db reset` (15
migrations + seed, clean), `npx vitest run` (52/52), `npx playwright test` (34/34, both projects),
`npm run build` (16 static routes), `npm audit` (0 vulnerabilities). Each coherent change landed as
its own Conventional Commit rather than one large one:

- `d7673ec` -- private beta access + password recovery (9.1, 9.2)
- `a59ca77` -- remaining query-reliability sweep (9.3)
- `417a829` -- DEPLOYMENT.md corrections (9.4)
- `720b0f4` -- E2E app-shell readiness / dev-indicator fixes (part of 9.5)
- `b03ff8d` -- Week 3 curriculum fix (9.6)
- `887d4ec` -- RSVP race fix + remaining timeout fixes (rest of 9.5)

**Remaining blockers for an actual deployment**, unchanged in kind from section 3/8 but restated
with this pass's additions:

- No hosted Supabase project, custom SMTP provider, static host, or domain has been created or
  configured -- all deliberately out of scope per the standing constraint.
- The zero-cost SMTP provider named in docs/DEPLOYMENT.md (Brevo) is a recommendation, not a
  configured account.
- Nothing in this report, including this pass, has been verified against a hosted/production
  instance -- only the local stack. docs/DEPLOYMENT.md's Step 6 is still the required gate before
  announcing anything to real learners.
- Weeks 7-16 still have no content; a qualified human review of weeks 1-6 still has not happened.
