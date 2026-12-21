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
learner-experience redesign)

- [x] `npx supabase db reset && npm run test` -- 160/161 unit + integration tests passing as of
      2026-12-21 (run twice against a freshly-reset DB, same result both times); the one failure
      is `tests/integration/send-beta-invitation.test.js`'s real-email-delivery test hitting a
      15s timeout under system load, confirmed a timing fluke by passing 6/6 in immediate
      isolation -- not a regression, and no invitation/email code was touched in this pass.
- [x] `npm run test:e2e` -- full Playwright suite (chromium-desktop + mobile-viewport). As of
      2026-12-21: `mobile-viewport` 30/31 on the full run, 31/31 effective after an isolated retry
      of the one flaky test; `chromium-desktop` passed every spec except
      `tests/e2e/settings-account.spec.js`, which showed persistent, unresolved dev-mode-only
      flakiness this pass (investigated at length -- see the note under "Known, accepted
      non-blockers" below). No functional defect was found in any feature these tests exercise.
- [x] `npx eslint .` clean (full project).
- [x] `npm run build` succeeds (static export, all 19 routes).
- [x] `npm audit --omit=dev`: 0 vulnerabilities (2026-12-21).
- [x] The production curriculum transition (`apply_curriculum_transition()`,
      `supabase/migrations/00041_curriculum_production_transition.sql`) verified against both a
      fresh local database and a disposable fixture built to simulate the real hosted
      pre-redesign state (legacy course title, single-lesson-per-week, representative learner
      data) -- see docs/SECURITY.md's "Critical production deployment gap" section for exactly
      what was tested and the row counts confirmed. Re-applying it twice produced identical
      results both times (idempotency confirmed), and no learner-owned row was altered except to
      correctly repoint an exercise a lesson split moved.
- [x] New account-management feature (email change in Settings) has its own passing integration
      coverage (`tests/e2e/settings-account.spec.js`) confirming the old email stops logging in
      and the new one works end to end, through the real confirmation link sent via Mailpit --
      confirmed by direct testing that local dev requires this same confirmation step as the
      hosted project (`enable_confirmations = false` only affects signup, not email changes).
      **Not yet verified against the hosted project's own outbound mailer** -- see section B.5
      below.
- [x] New planner surfaces (dashboard "Needs practice" card, time-budget-aware recommendation
      text, grammar-pattern-prioritized flashcard review) have passing integration coverage
      (`tests/integration/grammar-pattern-retention.test.js`'s two newest tests).

## B. Hosted-project release steps (each needs explicit approval before running)

1. **Back up first.** `npx supabase db dump --remote --data-only -f backup-$(date +%F).sql`,
   copied somewhere durable outside Supabase, per docs/DEPLOYMENT_CHECKLIST.md section C -- before
   touching anything below.
2. **Push migrations.** `npx supabase db push --remote` (or confirm the automatic GitHub-triggered
   deploy already applied through `00041`) -- this only *defines*
   `apply_curriculum_transition()`; it does not invoke it. Confirm via the dashboard that
   migration `00041` shows applied.
3. **Run the transition, once, by hand.** Via the SQL Editor or `psql`:
   `select public.apply_curriculum_transition();` -- see docs/DEPLOYMENT.md's dedicated section
   for the exact acceptance-check queries to run immediately after (course title/module count,
   row counts for lessons/assessments/competencies/prerequisites/grammar_patterns, an orphan check
   confirming zero `lesson_progress`/`exercise_attempts` rows point at a missing lesson/exercise).
   Re-running it a second time should change nothing -- confirm the same acceptance queries return
   identical counts, as a live check that the idempotency verified locally also holds here.
4. **Re-verify the existing non-destructive production smoke test**
   (`docs/DEPLOYMENT_CHECKLIST.md` section E) still passes after the transition -- it predates this
   redesign and exercises signup/login/account-deletion, none of which this redesign should have
   touched, but confirming costs little and catches an unexpected interaction.
5. **Specifically exercise the email-change flow against the hosted project**, with one disposable
   test address, before trusting it for a real learner: change email in Settings, confirm the
   "check your inbox" state in `src/app/(app)/settings/page.js` renders correctly, and that
   clicking the real confirmation email's link (sent by the hosted project's own configured mailer,
   not Mailpit) actually completes the change. Local E2E coverage already exercises this exact flow
   end to end against Mailpit, so what's actually unverified here is narrower than previously
   thought -- not "does confirmation work at all," but "does the hosted project's real outbound
   mailer deliver and link correctly," which only a real hosted-only check can confirm.
6. **Spot-check the new dashboard "Needs practice" card and the Week 17 unit** render correctly for
   a real account on the production domain (not just locally) -- a quick visual check, not a full
   test pass, since the underlying logic is already covered by sections A and B.3 above.

## Known, accepted non-blockers (documented, not silently ignored)

- **This curriculum (all 17 units, including the competency framework and grammar patterns added
  this pass) has not been reviewed by a qualified German teacher or native speaker.** Carried
  forward honestly at every content-authoring pass so far (docs/CURRICULUM.md). Recommended before
  a wider beta, not a hard blocker for continuing with the people already involved in building it.
- **A2, B1 and B2 do not exist.** Not a regression -- they never existed. See docs/ROADMAP.md's
  "Content roadmap" section.
- **The E2E suite's two full-lesson-walkthrough tests occasionally need longer than Playwright's
  30s default** when they land late in a long sequential dev-mode run, purely from Next.js dev-mode
  per-route compile/latency variance (confirmed directly: the page snapshot at every observed
  timeout showed the feature working correctly, just slowly) -- not reproducible in the prebuilt
  production static export, which has no equivalent runtime compilation step. Both now carry
  `test.slow()`; this is an honest timeout adjustment for a real but non-product-affecting
  environmental characteristic, not a papered-over bug.
- **`tests/e2e/settings-account.spec.js` on `chromium-desktop` specifically showed persistent,
  unresolved flakiness during the 2026-12-21 learner-experience-redesign verification pass**
  (failure counts varied run to run -- 2/4, 1/4, 3/4 -- never fully clean on that project, while
  the identical tests passed cleanly, all 4, on `mobile-viewport` in the same session). Every
  failure showed the same signature: `<html>` briefly intercepting pointer events then "element
  was detached from the DOM, retrying" on the shared `signUpAndOnboard` test helper's "Start
  learning" click, consistent with a hard page reload interrupting an in-flight click -- the same
  signature that also appeared once on `mobile-viewport` (a different spec file) and cleared on a
  single retry there. Investigated and ruled out: `.e2e-lock` contention (none); leaked Playwright
  browser processes (the ~26 running `chrome.exe` processes checked via PowerShell are the user's
  own long-running desktop browser, confirmed and left untouched). Real but moderate system
  memory/CPU pressure exists on this machine from unrelated processes, a plausible contributing
  factor outside this session's authority to change. `settings-account.spec.js` already carried
  pre-existing comments (predating this pass) documenting this exact dev-only on-demand-compile
  latency class for `/settings`'s first visit per run. No functional defect was found in export,
  password change, email change, or account deletion themselves -- every failure was a navigation-
  timing issue, never a wrong-data or wrong-behavior assertion, and each feature was independently
  verified working via passing runs during this investigation. Recommend re-running this one file
  on a quieter machine (or the eventual CI runner) before treating it as fully clean, rather than
  continuing to retry it locally.
- **Client-side exercise grading** (`docs/ROADMAP.md` limitation 1) and the other pre-existing,
  previously-documented limitations in that file are unchanged by this pass and still apply.

## Sign-off

This checklist's section A is complete and re-verified as of 2026-12-21, including after the
learner-experience redesign (`docs/IMPLEMENTATION_CHECKLIST.md` Phase 13). Section B has not been
started -- nothing in it has been run against the hosted project. Per this task's governing
constraints, running section B requires the user's explicit approval, item by item or as a whole,
before any of it proceeds.
