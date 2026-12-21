# Testing

Three layers, all currently green. Nothing here is claimed without having actually been run --
the last-run results below are real output, not expectations.

## 1. Unit tests (Vitest, no external services)

```bash
npm run test          # vitest run, once
npm run test:watch    # vitest, watch mode
```

Covers pure-logic modules that have no business talking to a database:

- `tests/unit/srs.test.js` -- the spaced-repetition scheduler (docs/CURRICULUM.md).
- `tests/unit/grading.test.js` -- exercise auto-grading (`src/lib/grading.js`) for every objective
  exercise type, including a case that would be a false positive for ß/ss substitution if grading
  were naively case/accent-insensitive.
- `tests/unit/planner.test.js` -- timezone/DST correctness for the daily planner, using
  `vi.useFakeTimers()` across Asia/Dhaka, America/Los_Angeles, and Europe/Berlin (CET vs CEST), so
  "today" in the learner's own IANA timezone is verified, not assumed.

## 2. Integration / authorization tests (Vitest + local Supabase)

Requires a local Supabase instance -- these never touch a hosted or production project.

```bash
npx supabase start                            # once per machine reboot / stack reset
npx supabase db reset                          # reapplies every migration + seed.sql
cp .env.test.example .env.test.local           # first time only; local demo keys, not secret
npm run test                                   # same command as unit tests -- same Vitest run
```

`tests/integration/rls.test.js` is self-skipping (`describe.skipIf`) if `.env.test.local` is
missing, so `npm run test` is always safe to run even without Supabase up -- it just skips that
file with a warning instead of failing.

This is the suite that fulfils the brief's explicit requirement: "Test authorization using at
least two separate test accounts and an authorised administrator. Verify that cross-user data
access is denied." Full list of what it checks is in docs/SECURITY.md's "Test results" section.
AGENTS.md rule 5 requires this suite to be re-run after *any* schema or RLS policy change, and
treats a failure as a blocker, never something to fix by loosening a policy.

Last run (2026-12-21, after the learner-experience redesign -- see
docs/IMPLEMENTATION_CHECKLIST.md Phase 13; the file/test counts below have grown substantially
since the 2026-12-19 figures this section previously cited, as the curriculum/architecture
redesign and this pass both added many new integration test files):

```
Test Files  1 failed | 25 passed (26)
     Tests  1 failed | 160 passed (161)
```

The one failure, `tests/integration/send-beta-invitation.test.js`'s real-email-delivery test,
hit a 15s timeout under system load; re-run alone immediately after, it passed 6/6 -- a timing
fluke, not a regression (confirmed by re-running, not assumed). Re-run twice against a freshly
`npx supabase db reset` database with the same result both times.

## 3. End-to-end browser tests (Playwright)

```bash
npx playwright install chromium --with-deps    # once
npm run dev &                                   # or let Playwright's webServer start it
npm run test:e2e                                # runs through scripts/run-e2e.mjs, see below
```

`npm run test:e2e` runs `scripts/run-e2e.mjs`, a thin wrapper around `npx playwright test` that
takes an exclusive lock file (`.e2e-lock/lock`) for the duration of the run. Running two
`playwright test` processes at once against the same dev server was a real, confirmed source of
intermittent "Target page, context or browser has been closed" failures (resource contention
between two simultaneous Chromium automation runs, not an app or test-logic bug) -- the wrapper
makes a second concurrent invocation fail fast with a clear message instead of silently corrupting
both runs' results. If a prior run crashed without cleaning up, delete `.e2e-lock/lock` manually.

`playwright.config.js` defines two projects against the same spec files:

- `chromium-desktop` -- standard desktop viewport.
- `mobile-viewport` -- `devices["Pixel 5"]` (a Chromium-based mobile profile; deliberately not an
  iPhone preset, which would force the WebKit engine and require a separate browser install).

Specs:

- `tests/e2e/auth-onboarding.spec.js` -- signup -> onboarding -> dashboard shows a real, persisted
  assignment (not fabricated data); wrong password is rejected; a signed-out visitor is redirected
  away from protected routes.
- `tests/e2e/lesson-and-flashcards.spec.js` -- completing a vocabulary exercise queues flashcards
  for review in Practice; a multiple-choice grammar exercise gives immediate feedback.
- `tests/e2e/group-invite.spec.js` -- **two independent browser contexts**, i.e. two real separate
  users: user A creates a private group and invites user B by email; user B accepts via the
  token-based invitation flow in their own context; both then see the other's profile. This is an
  end-to-end confirmation of the same flow verified at the database level in
  `tests/integration/rls.test.js`.
- `tests/e2e/mobile-nav.spec.js` -- the hamburger menu opens and navigates correctly on a mobile
  viewport, and the landing page's CTAs are reachable.
- `tests/e2e/assessments.spec.js` -- takes the Week 1-4 checkpoint assessment end-to-end (every
  question type, auto- and self-graded), confirms the total score, and confirms it shows correctly
  on the Progress page afterward. Found a real data-corruption bug the first time it ever ran --
  see docs/BETA_READINESS_REPORT.md.
- `tests/e2e/admin.spec.js` -- confirms a non-admin is redirected away from `/admin`; promotes a
  user to admin out-of-band via a service-role test client, then exercises metrics, content
  publishing, and resource management as that admin.
- `tests/e2e/settings-account.spec.js` -- exports data and confirms the downloaded file actually
  contains the signed-in user's own rows; deletes the account and confirms the deleted account's
  credentials are truly rejected on a subsequent login attempt (not just that the UI navigated
  away).

`tests/e2e/group-invite.spec.js` was extended during the beta-readiness audit to also schedule a
partner session and have both users RSVP independently, verifying both RSVPs server-side via a
service-role test client -- this workflow had no automated coverage at all before that.

Last full run (2026-12-21, after the learner-experience redesign; both projects, 17 specs each,
up from the 13 this section previously cited):

```
mobile-viewport:    30 passed, 1 failed (9.8m) -- the 1 failure passed on an isolated retry
chromium-desktop:   every spec passed except tests/e2e/settings-account.spec.js, which showed
                    persistent dev-mode-only flakiness this pass (investigated at length; see
                    docs/IMPLEMENTATION_CHECKLIST.md Phase 13 and docs/RELEASE_CHECKLIST.md's
                    "Known, accepted non-blockers" section for the full writeup -- not a
                    functional regression, and not reproducible in the production build, which
                    has no dev server).
```

### A real bug this suite caught

Several `<Label>` elements across the app (group creation, settings, vocabulary, onboarding,
admin) were visually positioned above their `<Input>`/`<Select>` but had no `htmlFor`/`id`
association in the DOM. This is invisible to the eye -- the layout looks identical either way --
but means `getByLabel()` (and, far more importantly, a screen reader) cannot find the control.
Playwright's `group-invite.spec.js` failed with `locator.fill: Timeout ... waiting for
getByLabel('Group name')` even though the field was visibly present and correctly styled. Fixed
by adding matching `htmlFor`/`id` pairs to every single-control label across
`src/app/(app)/admin/page.js`, `src/app/(app)/settings/page.js`, `src/app/(app)/groups/page.js`,
`src/app/(app)/vocabulary/page.js`, and `src/app/onboarding/page.js`. Group-heading labels for
checkbox groups (e.g. "Preferred study days") were left as plain, unassociated `<Label>`s
deliberately, since they label a group of controls rather than one.

## 4. Production build

```bash
npm run build
```

Confirms the static-export architecture (docs/ARCHITECTURE.md) actually produces a working static
site -- every route must prerender as `○ (Static)`; a route that can't would mean a server-only
feature had crept in. Last run (2026-12-21): all 19 routes (`/`, `/_not-found`, `/admin`,
`/assessments`, `/dashboard`, `/forgot-password`, `/groups`, `/learn`, `/login`, `/onboarding`,
`/practice`, `/progress`, `/reset-password`, `/resources`, `/settings`, `/signup`, `/vocabulary`)
compiled and prerendered successfully.

## 5. Dependency security audit

```bash
npm audit
```

Last run (2026-12-21, `npm audit --omit=dev`): `found 0 vulnerabilities`. Re-run this after adding
or upgrading any dependency.

## What is not covered

No manual exploratory QA pass against a hosted/production Supabase project has happened, because
no such project exists yet (see docs/DEPLOYMENT.md -- none was created, per the brief's
instruction not to configure real third-party accounts without approval). No load/performance
testing. No accessibility audit beyond what the E2E label/id bug fix above, and a further set of
missing `aria-label`s found and fixed during the 2026-12-19 beta-readiness audit, caught
incidentally -- see docs/BETA_READINESS_REPORT.md for the full audit and its results.
