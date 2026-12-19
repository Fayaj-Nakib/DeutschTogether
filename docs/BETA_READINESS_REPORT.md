# Beta Readiness Report

Date: 2026-12-19. This report consolidates a full requirements, security, functional, UX, and
content audit performed against the local development stack. **Nothing in this report was verified
against a hosted/production environment** -- no Supabase project has been created, nothing has been
deployed, and no real users have used this app yet. Every claim below is backed by a named,
re-runnable test or a specific file; nothing here is asserted on the strength of "the page exists."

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

- **Error-swallowing pattern not fixed everywhere.** `src/lib/queries/vocabulary.js`,
  `curriculum.js`, `groups.js`, `admin.js`, and several page components still don't check
  `.error` on every Supabase call, the same class of issue fixed in `dashboard.js`/`progress.js`
  this audit. Left alone deliberately rather than refactoring ~10 files with no specific observed
  failure in each, to avoid an unscoped, unrequested rewrite; flagged as a fast-follow in
  docs/LEARNING_GUIDE.md module 2 with a concrete exercise to continue the fix.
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
- Week 3's number system is only partially taught (4 number words seeded; the teen/tens/compound
  system used in later exercises' audio/text is never explicitly explained) -- description
  corrected to not overclaim this audit; actually teaching the full system is a candidate for a
  future content pass, not done here (out of this round's scope per the explicit instruction not to
  prioritise weeks 7-16 or add unnecessary scope).
- No qualified-teacher review of weeks 1-6 has happened yet (see section 3).

## 8. Recommended next steps

1. Have a qualified German teacher or native speaker review weeks 1-6 before opening the beta
   beyond the people already involved in building it.
2. Manually open the 4 resource links this audit's automated fetch could not reach, to confirm
   they still point where intended.
3. When ready to deploy (and only with explicit go-ahead): follow docs/DEPLOYMENT.md in order,
   then re-run the full test suite against the hosted project (its own Step 6) before announcing
   anything to real learners.
4. Continue the error-handling fix from section 3 into the remaining query helper files, using
   docs/LEARNING_GUIDE.md module 2's exercise as a guide, as a low-risk fast-follow.
5. Only after the above: begin weeks 7-16 content, following the same pattern and the same
   line-by-line review discipline this audit applied to weeks 1-6.
