# Architecture

## Overview

```
Browser (Next.js static export: HTML/CSS/JS, installable as a PWA)
        |
        |  HTTPS, anon key, every request carries the signed-in user's JWT
        v
Supabase project
  - PostgREST  -> every table, every row gated by Row Level Security
  - GoTrue (Auth)
  - Edge Functions -> the few operations that must NOT run with only the anon key
  - Postgres (the actual data + all business rules as SQL: triggers, RLS, SECURITY DEFINER fns)
```

There is no application server. The Next.js app builds to static files
(`next.config.mjs`: `output: "export"`) and can be hosted anywhere that serves static files for
free: Cloudflare Pages, Netlify, GitHub Pages, Vercel's static tier, etc. All dynamic behaviour --
auth, reads, writes, business rules -- is delegated to Supabase.

## Why static export + Supabase

The brief requires zero recurring infrastructure cost, no paid APIs, and compatibility with
static frontend hosting, while still needing a real multi-user Postgres database, auth, and
server-side enforcement of "who can see/edit what." Supabase's free tier provides Postgres + Auth
+ Row Level Security + Edge Functions without running any server of our own. Static export means
the frontend has no server-side rendering cost or cold-start concerns either.

The trade-off: no Next.js Server Actions, Route Handlers, or middleware. Every protected route is
guarded client-side (`src/hooks/use-require-auth.js` + `src/app/(app)/layout.js`), and every
dynamic "detail" view uses a query string instead of a dynamic route segment (`/learn?lesson=<id>`
rather than `/learn/[lessonId]`), because static export can only prerender route segments it knows
about at build time -- it cannot prerender a page per database row that gets created after the
site is built.

## Where business logic lives

- **Authorization** is enforced in Postgres via Row Level Security (see docs/DATABASE.md and
  docs/SECURITY.md). The frontend never "trusts" its own checks for access control -- the
  database is the actual enforcement point. UI-level guards exist only for UX (don't show a
  signed-out user the dashboard), not as a security boundary.
- **Who may register at all** is the same pattern applied to signup itself
  (`supabase/migrations/00015_beta_invitations.sql`, extended by `00043_registration_modes.sql`):
  `handle_new_user()`, a trigger on `auth.users`, decides inside the same transaction as the
  account's creation, regardless of which client called `signUp()`. The admin-configurable
  registration mode (individual invitations / reusable links / open) and the allow-list it
  coexists with are both re-read there, not trusted from anything the signup page sent except the
  one opaque link token itself (which the trigger independently validates against
  `registration_links`). `/signup`'s own `getRegistrationMode()`/`validateRegistrationLink()` calls
  exist only so a visitor sees an honest, specific reason before filling in a form -- same
  never-the-real-boundary caveat as every other client-side guard in this app.
- **Privileged operations** that an RLS policy cannot safely express as "the current user may do
  this" -- namely deleting a whole account -- are a Supabase Edge Function
  (`supabase/functions/delete-account`) that verifies the caller's own JWT, then uses the
  `service_role` key (an Edge Function secret, never shipped to the browser) to perform the
  deletion. This is the "properly authorised backend function" the brief asks for in place of a
  server. A second privileged-operation pattern, not needing a whole Edge Function, is a Postgres
  `SECURITY DEFINER` RPC combined with a trigger that only that RPC can satisfy: `complete_lesson()`
  (`supabase/migrations/00030_lesson_mastery_system.sql`) recomputes a lesson's mastery outcome
  itself from the caller's own stored `exercise_attempts`, and a `BEFORE` trigger on
  `lesson_progress` rejects any other write that tries to set `status = 'completed'` directly --
  see docs/SECURITY.md's "Beginner Learning Experience / mastery milestone" section.
- **Spaced repetition** (`src/lib/srs.js`), **grading** (`src/lib/grading.js`), and the **daily
  planner** (`src/lib/planner.js`) are pure, framework-free JS functions, unit tested directly,
  that run in the browser and write their results back to Supabase under RLS.

## Directory layout

```
src/app/                 Next.js App Router pages (route groups: (app) = authenticated shell)
src/components/          UI (shadcn/ui in components/ui, feature components elsewhere)
src/lib/supabase/        Supabase browser client singleton
src/lib/queries/         One file per domain: thin data-access functions wrapping supabase-js
src/lib/validation/      Zod schemas for every form
src/lib/srs.js           Spaced-repetition scheduler (pure)
src/lib/grading.js       Exercise auto-grading (pure)
src/lib/planner.js       Daily assignment generator
supabase/migrations/     Numbered, append-only SQL migrations (schema + RLS, see docs/DATABASE.md)
supabase/seed.sql        Original A1 curriculum; calls additive foundation/transfer authoring functions
supabase/functions/      Edge Functions (currently: delete-account)
tests/unit/              Vitest, pure-logic
tests/integration/       Vitest against a local Supabase instance (RLS/authorization)
tests/e2e/                Playwright, full browser flows incl. two-user scenarios
```

## Known architectural limitations (see docs/SECURITY.md and docs/ROADMAP.md for detail)

- Objective-exercise answer keys (`exercises.correct_answer`) are readable by any authenticated
  user via the network tab, because the immediate per-exercise feedback (correct/incorrect, which
  option was right) happens client-side in `src/lib/grading.js`. This is still an accepted
  trade-off for a non-commercial MVP with nothing graded at high stakes; the fix remains a grading
  Edge Function. A full lesson's final mastery outcome is a separate, already-hardened case: the
  client-side score is never trusted for that -- `complete_lesson()` (above) recomputes it
  server-side from the learner's own persisted attempts before any "mastered" status is recorded.
- The PWA caches the app shell only, not Supabase data -- there's no offline-first data sync.
- Rich in-app authoring of exercise JSON content isn't built; admins add new exercises via
  Supabase Studio using the schema documented in docs/CURRICULUM.md.
