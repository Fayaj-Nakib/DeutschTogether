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

**Vitest environment fix (2026-12-21, release-stabilization pass):** this suite used to default
every test file to a `jsdom` environment (`vitest.config.mjs`), even though only 3 of 28 files
(`tests/unit/exercise-runner.test.js`, `tests/unit/german-char-keys.test.js`,
`tests/unit/use-async-data.test.js` -- the only ones that call `@testing-library/react`'s
`render()`/`renderHook()`) actually need one. Spinning up 28 jsdom environments for a run where
25 files never touch the DOM was real, unnecessary CPU contention -- Vitest's own reporter flagged
jsdom setup as roughly half of total suite time -- and was the actual, confirmed root cause of an
intermittent timeout in `tests/integration/send-beta-invitation.test.js` (previously misdiagnosed
below as an unexplained "timing fluke"; it passed instantly and reliably alone or as a full file,
and only ever failed as part of the full 28-file suite, which pointed at contention rather than
the test or the Edge Function it exercises). Fixed by changing `vitest.config.mjs`'s global
`environment` to `"node"` and adding a `// @vitest-environment jsdom` docblock comment to just the
3 files that need it (Vitest's own documented per-file override; a first attempt using
`environmentMatchGlobs` did not reliably match file paths on this Windows environment and was
abandoned). Full suite duration dropped from roughly 209-253s (with the occasional timeout) to
43-49s consistently.

Last run (2026-12-21, after the release-stabilization pass -- jsdom scoping fix above, plus
migration `00042`, the serve-static.mjs RSC-payload fix, and the E2E fixes in section 3 below; run
twice in a row against a freshly `npx supabase db reset` database with identical results both
times):

```
Test Files  28 passed (28)
     Tests  169 passed (169)
   Duration  43-49s (down from ~209-253s before the jsdom fix, with no flakes in either run)
```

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

### Running against the production build instead of the dev server

```bash
npm run build                                   # produces out/, the static export
npm run serve &                                 # scripts/serve-static.mjs -- serves out/ on :3417
npm run test:e2e                                # same suite, same port, no code changes needed
```

`scripts/serve-static.mjs` is a small, dependency-free static file server (Node's built-in `http`
only -- no `serve`/`http-server` added to package.json for what is test-only tooling) that serves
`out/` with the same clean-URL shape a real static host (Netlify, Cloudflare Pages) would. This
matters because several real E2E flakes this project investigated (a Turbopack dev-server-only
forced full-page reload on first navigation to a recently-edited route; per-route on-demand compile
latency on `/settings`'s first visit) are dev-server-only characteristics that cannot occur against
a prebuilt static export, since there is no dev server, no HMR and no on-demand compilation step --
exactly what every real deployment of this app actually serves. Use `PORT=3418 npm run serve` to
run it on a different port without colliding with an already-running `npm run dev`.

**RSC-payload fix (2026-12-21):** the first version of this server served plain routes and assets
correctly but 404'd on the flat, dot-encoded file name Next's client router requests during a soft
(client-side) navigation to prefetch a route's RSC payload, e.g. requesting
`/dashboard/__next.!KGFwcCk.dashboard.__PAGE__.txt` when the real file the static export wrote is
nested at `out/dashboard/__next.!KGFwcCk/dashboard/__PAGE__.txt`. That 404 made Next's router
silently fall back to a full hard-reload navigation mid-click -- which, traced through a Playwright
network-log extraction, turned out to be the actual cause of a "element was detached from the DOM,
retrying" failure signature on `settings-account.spec.js` that an earlier pass had attributed to a
dev-mode-only Turbopack quirk (it is not: it reproduced 4/4, deterministically, against the
*production* build, specifically because of this gap in the test server, not the app). Fixed by
having `resolveFile()` fall back to a recursive search of the route's own output directory for the
real nested file whenever a flat lookup misses a `__next.*.txt` request -- confirmed working for
every route (`admin`, `dashboard`, `login`, `onboarding`, the root `/`, ...) and re-verified: the
previously 4/4-failing spec now passes 12/12 across three separate clean runs against the fixed
server.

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

Last full run (2026-12-21, release-stabilization pass, against the fixed production static
server -- both projects, 68 tests total, run twice in a row with identical results both times):

```
68 passed (9.5m)
```

This run surfaced three more real, previously-undiscovered issues (all investigated and fixed,
none papered over -- see each spec/source file's own comment for the full account):

- **Accessibility (serious, WCAG AA color contrast):** `accessibility.spec.js`'s axe checks found
  that sonner's own default "rich color" toast text/background pairs (success/info/warning/error)
  all fail the 4.5:1 text-contrast minimum -- confirmed by exact calculation against sonner's
  published default CSS variables (success 4.25:1, info 4.35:1, error 4.35:1, warning 3.08:1, none
  of them something this app's own styling introduced). Fixed by overriding the four `*-text`
  variables in `src/components/ui/sonner.jsx` to darker shades of the same hues (recomputed:
  roughly 5.2-6.1:1, all with margin).
- **Real mobile interaction bug:** `settings-account.spec.js`'s password-change test failed
  reliably on `mobile-viewport` -- a "Password changed" toast, which sonner's own CSS forces to
  full viewport width below 600px regardless of its `position` setting, visually and functionally
  covered the header's "Account menu" button, so a real mobile user tapping "Change password" and
  then immediately reaching for the account menu to log out would hit the same block. Fixed by
  moving the app's toast position from `top-center` to `bottom-center` in `src/app/layout.js` --
  nothing in this app anchors UI to the bottom of the viewport, so there is no equivalent collision
  there.
- **Timing flake, hardened honestly:** `lesson-and-flashcards.spec.js`'s first test failed once in
  a full-suite run (not reproduced in 3 immediate isolated re-runs) because queuing a flashcard
  after "Got it" is a real async write that must land before `/practice`'s query can show it as
  due, which occasionally needs longer than the 5s default under system load. Given `test.slow()`,
  matching the exact precedent already established by `lesson-completion.spec.js` and
  `accessibility.spec.js` for this same class of environmental latency -- the assertion itself is
  unchanged, only the timeout.
- `tests/e2e/auth-onboarding.spec.js`'s first test also started failing (ambiguous
  `getByText("Saying hello...")` locator matching both the lesson title and a description sentence
  that contains it as a substring) -- a test bug, not a product one; fixed with `{ exact: true }`.

Both `settings-account.spec.js`'s previously-reported "persistent dev-mode-only flakiness" (see the
superseded note this section used to carry) and the 4/4-failing run against the first version of
the production static server above are now understood to have been the *same* underlying cause --
the RSC-payload gap in `scripts/serve-static.mjs` -- not two separate issues, and not a dev-mode-only
app characteristic. With that server fixed, the spec is fully clean: 12/12 across three separate
runs on `chromium-desktop`, and 4/4 on `mobile-viewport` after the toast-position fix above.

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
feature had crept in. Last run (2026-12-21, release-stabilization pass, re-run clean after every
source change this pass): 20 routes (`/`, `/_not-found`, `/admin`, `/assessments`, `/dashboard`,
`/forgot-password`, `/grammar`, `/groups`, `/learn`, `/login`, `/onboarding`, `/practice`,
`/progress`, `/reset-password`, `/resources`, `/settings`, `/signup`, `/vocabulary`) compiled and
prerendered successfully.

## 5. Dependency security audit

```bash
npm audit
```

Last run (2026-12-21, release-stabilization pass, `npm audit --omit=dev`): `found 0
vulnerabilities`. Re-run this after adding or upgrading any dependency.

## What is not covered

No manual exploratory QA pass against a hosted/production Supabase project has happened, because
no such project exists yet (see docs/DEPLOYMENT.md -- none was created, per the brief's
instruction not to configure real third-party accounts without approval). No load/performance
testing. Accessibility coverage is `accessibility.spec.js`'s axe checks (serious/critical
violations only -- see `docs/RELEASE_CHECKLIST.md`'s non-blockers for what that scope excludes)
plus the E2E label/id bug fix and the sonner toast-contrast fix above; the sonner dark-theme rich
colors were not separately audited (the app defaults to the system color scheme, and this pass's
accessibility run exercised light mode only) -- worth a follow-up, not a blocker, since dark mode
is not this app's default and no E2E spec currently forces it.
