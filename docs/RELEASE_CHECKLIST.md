# Release Checklist: the curriculum/architecture redesign

A checkable companion specifically for releasing **this redesign** (the competency framework,
grammar-pattern retention, the two-lesson week split, week 17, the new assessments, the planner and
account-management additions made throughout this pass, plus the 2026-12-21 learner-experience
redesign across the learning path, lesson UI, dashboard, onboarding, assessments and accessibility --
see `docs/IMPLEMENTATION_CHECKLIST.md` Phase 13) to the hosted project, which went live on
2026-12-19 (`https://deutsch.fayajnakib.com`, per `docs/DEPLOYMENT_CHECKLIST.md`) and already has
real learner data on it. `docs/DEPLOYMENT_CHECKLIST.md` is the *infrastructure* checklist (hosting,
SMTP, Auth config) and is already substantially complete; this document is the *content/
architecture* checklist for safely layering this redesign on top of that already-live project
without losing or corrupting anything a real learner has done.

**Do not check off section B below without explicit approval to run anything against the hosted
project.** Everything in section A is local-only and already done as of this pass; it's listed here
so a reviewer can see what the release is actually built on, not to imply it still needs doing.

## A. Local verification (done as of this pass, 2026-12-20; re-verified 2026-12-21 after the
learner-experience redesign; re-verified again 2026-12-21 after a dedicated release-stabilization
pass -- see docs/TESTING.md for the full account of every fix below)

- [x] `npx supabase db reset && npm run test` -- **169/169 unit + integration tests passing, run
      twice in a row with identical results, no flakes.** The previous 160/161 figure's one
      failure (`tests/integration/send-beta-invitation.test.js` timing out intermittently) is
      root-cause fixed, not merely re-observed as a fluke: `vitest.config.mjs` defaulted every
      test file to a `jsdom` environment even though only 3 of 28 ever touch the DOM, and spinning
      up 25 unnecessary jsdom environments was real CPU contention that occasionally starved that
      test past its timeout. Fixed by defaulting to `environment: "node"` and opting the 3 files
      that need jsdom back in via a per-file docblock comment. Suite duration dropped from
      ~209-253s to 43-49s.
- [x] `npm run test:e2e` -- full Playwright suite (chromium-desktop + mobile-viewport), **run
      against the production static build (`npm run build && npm run serve`), not the dev
      server, per this pass's explicit instruction to prefer that where possible. 68/68 passing,
      run twice in a row with identical results.** The previous "persistent dev-mode-only
      flakiness" on `tests/e2e/settings-account.spec.js` is now understood, root-cause fixed, and
      resolved: it was never dev-mode-only. It was `scripts/serve-static.mjs` 404-ing on Next's
      RSC-payload prefetch requests during client-side navigation, which made Next's router fall
      back to a hard reload mid-click -- exactly the "element was detached from the DOM, retrying"
      signature previously seen. Fixed in the static server itself. Two further real, previously-
      undiscovered issues surfaced and were fixed once E2E ran cleanly against a correct server:
      a genuine WCAG AA color-contrast failure in sonner's default toast "rich colors" (all four
      variants measured under 4.5:1; fixed with darker text colors), and a real mobile UX bug
      where a toast notification's mobile-forced full-width layout blocked the header's account
      menu button (fixed by moving toasts to `bottom-center`). See docs/TESTING.md section 3 for
      the complete account, including the one test-only fix (an ambiguous locator) and one
      test-only timing hardening (`test.slow()`, matching existing precedent).
- [x] `npx eslint .` clean (full project, re-verified against the final working tree).
- [x] `npm run build` succeeds (static export, 20 routes, re-verified against the final working
      tree).
- [x] `npm audit --omit=dev`: 0 vulnerabilities (2026-12-21, re-verified against the final working
      tree).
- [x] **Migration `00041` rechecked for production compatibility, execution permissions,
      idempotency, and historical-data preservation, per this pass's explicit instruction** -- and
      a real, previously-undetected bug was found and fixed. `00041`'s own `revoke execute ...
      from public` did not actually restrict who could call `apply_curriculum_transition()`:
      Supabase grants `EXECUTE` on every new `public`-schema function to `anon`, `authenticated`
      and `service_role` individually at creation time, a mechanism a bare `revoke ... from
      public` does not undo. Confirmed via `has_function_privilege()`: before the fix, all three
      roles could call this curriculum-mutating function directly via `.rpc()`; after adding
      `supabase/migrations/00042_curriculum_transition_execute_hardening.sql` (matching the
      pattern already used in `00035`/`00039`) and a fresh `db reset`, only `postgres` can.
      Idempotency and learner-data preservation were independently re-verified via a fresh fixture
      rehearsal (real signed-in user, real `exercise_attempts`/`complete_lesson` RPC calls, a
      flashcard pair) built on top of a database reverted to a faithful pre-redesign shape: the
      post-transition row counts were byte-identical to a fresh `seed.sql` database, re-running
      the function a second time changed nothing further, and every one of the fixture's
      learner-owned rows survived with its original score/status/id, with the moved exercise's
      `exercise_attempts` row correctly resolving to the new split lesson by its unchanged
      `exercise_id`. See docs/DEPLOYMENT.md's "Applying the curriculum transition" section for the
      full write-up and the acceptance-check queries. **`00042` must be deployed together with (or
      before) `00041` -- see section B below.**
- [x] New account-management feature (email change in Settings) has its own passing integration
      coverage (`tests/e2e/settings-account.spec.js`) confirming the old email stops logging in
      and the new one works end to end, through the real confirmation link sent via Mailpit --
      confirmed by direct testing that local dev requires this same confirmation step as the
      hosted project (`enable_confirmations = false` only affects signup, not email changes).
      **Account export, password change, email change, and account deletion were each
      independently re-verified end to end this pass** (all 4 specs in
      `tests/e2e/settings-account.spec.js`, both desktop and mobile viewports, against the
      production build) -- 8/8 passing. **Not yet verified against the hosted project's own
      outbound mailer** -- see section B.5 below.
- [x] New planner surfaces (dashboard "Needs practice" card, time-budget-aware recommendation
      text, grammar-pattern-prioritized flashcard review) have passing integration coverage
      (`tests/integration/grammar-pattern-retention.test.js`'s two newest tests).

## B. Hosted-project release steps (each needs explicit approval before running)

**Exact deployment order** -- each step depends on the one before it; do not reorder or skip:

1. **Back up first.** `npx supabase db dump --remote --data-only -f backup-$(date +%F).sql`,
   copied somewhere durable outside Supabase, per docs/DEPLOYMENT_CHECKLIST.md section C -- before
   touching anything below. Do not proceed past this step without a confirmed, durably-stored
   backup.
2. **Push migrations through `00042`, not just `00041`.** `npx supabase db push --remote` (or
   confirm the automatic GitHub-triggered deploy already applied through `00042`). `00041` alone
   *defines* `apply_curriculum_transition()` but leaves it callable by `anon`/`authenticated`/
   `service_role` via the Data API until `00042`'s explicit `revoke` lands -- **pushing `00041`
   without `00042` immediately behind it, even briefly, is a real window where any client could
   invoke the curriculum-mutating function.** Confirm via the dashboard that migration `00042`
   (not just `00041`) shows applied before continuing.
3. **Confirm the permission fix actually landed**, before running the transition itself: via the
   SQL Editor or `psql`, `select rolname, has_function_privilege(rolname,
   'public.apply_curriculum_transition()', 'execute') from (values ('anon'), ('authenticated'),
   ('service_role')) as t(rolname);` must return `false` for all three. If any return `true`,
   `00042` did not apply correctly -- stop and investigate before step 4.
4. **Run the transition, once, by hand.** Via the SQL Editor or `psql` (as a role with privilege --
   the `postgres` superuser, or whichever role the dashboard's SQL Editor runs as):
   `select public.apply_curriculum_transition();` -- see docs/DEPLOYMENT.md's dedicated section
   for the exact acceptance-check queries to run immediately after (course title/module count,
   row counts for lessons/assessments/competencies/prerequisites/grammar_patterns, an orphan check
   confirming zero `lesson_progress`/`exercise_attempts` rows point at a missing lesson/exercise).
   Re-running it a second time should change nothing -- confirm the same acceptance queries return
   identical counts, as a live check that the idempotency verified locally also holds here.
5. **Re-verify the existing non-destructive production smoke test**
   (`docs/DEPLOYMENT_CHECKLIST.md` section E) still passes after the transition -- it predates this
   redesign and exercises signup/login/account-deletion, none of which this redesign should have
   touched, but confirming costs little and catches an unexpected interaction.
6. **Specifically exercise the email-change flow against the hosted project**, with one disposable
   test address, before trusting it for a real learner: change email in Settings, confirm the
   "check your inbox" state in `src/app/(app)/settings/page.js` renders correctly, and that
   clicking the real confirmation email's link (sent by the hosted project's own configured mailer,
   not Mailpit) actually completes the change. Local E2E coverage already exercises this exact flow
   end to end against Mailpit, so what's actually unverified here is narrower than previously
   thought -- not "does confirmation work at all," but "does the hosted project's real outbound
   mailer deliver and link correctly," which only a real hosted-only check can confirm.
7. **Spot-check the new dashboard "Needs practice" card and the Week 17 unit** render correctly for
   a real account on the production domain (not just locally) -- a quick visual check, not a full
   test pass, since the underlying logic is already covered by sections A and B.4 above.

### Post-deployment acceptance checks (run immediately after step 4, before calling the release done)

All read-only; every one of these should pass before trusting the transition on real learner data:

1. **Row counts match exactly** (course/module/lesson/exercise/assessment/competency/prerequisite/
   grammar-pattern counts) -- the three queries in docs/DEPLOYMENT.md's "Acceptance checks"
   subsection. Expected: 1 course, 17 modules, 34 lessons, 7 assessments, 27 competencies, 21
   prerequisites, 16 grammar patterns (matches the fresh-`seed.sql` baseline exactly).
2. **Zero orphaned learner rows** -- the `lesson_progress`/`exercise_attempts` orphan-check query
   in the same section must return zero rows. Any row returned means a real learner's progress
   broke and the release must be treated as failed, not patched forward.
3. **Idempotency, live-checked, not just trusted from the local rehearsal** -- re-run
   `select public.apply_curriculum_transition();` a second time against the hosted project and
   re-run check 1 above; the counts must be identical to the first run.
4. **Execute-permission check (step 3 above), re-run once more after the transition** -- confirms
   `00042`'s revoke is still in effect and nothing re-granted execute during the transition itself.
5. **A real learner's own existing progress, spot-checked manually**, not just the aggregate
   orphan check: pick one real pre-redesign account (with the account holder's knowledge/consent,
   or a project-owned test account if one exists on the hosted project) and confirm their
   `lesson_progress`/`exercise_attempts`/`flashcards` rows still show the same scores and
   completion state as before the transition, just correctly repointed to the split lesson where
   applicable.
6. Section B's remaining items (5-7 above: smoke test, email-change flow, visual spot-check).

## Known, accepted non-blockers (documented, not silently ignored)

- **This curriculum (all 17 units, including the competency framework and grammar patterns added
  this pass) has not been reviewed by a qualified German teacher or native speaker.** Carried
  forward honestly at every content-authoring pass so far (docs/CURRICULUM.md). Recommended before
  a wider beta, not a hard blocker for continuing with the people already involved in building it.
- **A2, B1 and B2 do not exist.** Not a regression -- they never existed. See docs/ROADMAP.md's
  "Content roadmap" section.
- **The E2E suite's lesson-walkthrough/flashcard-queuing tests occasionally need longer than
  Playwright's 5-30s defaults** when they land late in a long sequential run, from either
  Next.js dev-mode per-route compile/latency variance or (for the flashcard-queuing test
  specifically, confirmed 2026-12-21) a real async write that must land before the next page's
  query can show it as due. Confirmed directly each time: the page snapshot at every observed
  timeout showed the feature working correctly, just slowly, never a wrong-data or wrong-behavior
  assertion. All three now carry `test.slow()` -- an honest timeout adjustment for a real but
  non-product-affecting environmental characteristic, not a papered-over bug.
- **The `settings-account.spec.js` flakiness previously documented here as "persistent,
  unresolved... dev-mode-only" was investigated to a real root cause on 2026-12-21 and is now
  resolved, not merely re-labeled.** It was never dev-mode-only: `scripts/serve-static.mjs`
  (the test server for the *production* build) 404'd on Next's client-router RSC-payload prefetch
  requests during a soft navigation, which made Next fall back to a full hard reload mid-click --
  exactly the "element was detached from the DOM, retrying" signature previously seen, and
  reproducible 4/4, deterministically, once tested directly against the production build with
  that gap in place (disproving the earlier "dev-mode Turbopack quirk" theory). Fixed in the
  static server; re-verified clean: 12/12 across three separate `chromium-desktop` runs, 4/4 on
  `mobile-viewport`. See docs/TESTING.md section 3 for the full account, including two further
  real issues (a WCAG contrast failure and a mobile toast/header overlap bug) this same
  investigation surfaced and fixed.
- **Client-side exercise grading** (`docs/ROADMAP.md` limitation 1) and the other pre-existing,
  previously-documented limitations in that file are unchanged by this pass and still apply.

## Sign-off

This checklist's section A is complete and re-verified as of 2026-12-21, including after the
learner-experience redesign (`docs/IMPLEMENTATION_CHECKLIST.md` Phase 13) and a dedicated
release-stabilization pass the same day (unit+integration 169/169, full E2E 68/68 against the
production build, lint/build/audit all clean, migration `00041`+`00042` rechecked and verified).
Section B has not been started -- nothing in it has been run against the hosted project. Per this
task's governing constraints, running section B requires the user's explicit approval, item by
item or as a whole, before any of it proceeds.
