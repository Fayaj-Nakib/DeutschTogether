# Roadmap

What's genuinely done, what's genuinely not, and what the recommended next steps are. See
docs/PRD.md for the full status table against the original brief's requirements; this document
focuses on *why* each gap exists and what closing it would take.

## Known limitations carried forward from this build (see docs/SECURITY.md/ARCHITECTURE.md for detail)

1. **Client-side exercise grading.** `exercises.correct_answer` ships to the browser; a learner
   could read answer keys via devtools. Low-stakes/non-commercial, so accepted for now. Fix: a
   `grade-exercise` Edge Function that takes an attempt and returns only correct/incorrect + score,
   never the answer key, mirroring the `delete-account` function's pattern.
2. **No offline data sync.** The PWA service worker (`public/sw.js`) caches the app shell only, so
   the app *installs* and *opens* offline, but any Supabase read/write still needs connectivity.
   Fix would be a proper offline queue (e.g. IndexedDB-backed outbox, replayed on reconnect) --
   meaningfully more complex than this MVP warranted given the brief's "prioritise a working,
   secure learning application over ... speculative future features" instruction.
3. **No in-app authoring UI for exercise JSON content.** Admins can create/publish/unpublish
   courses, modules, and lessons, and manage resources/reports through `src/app/(app)/admin`, but
   writing a new exercise's `content`/`correct_answer` JSON (docs/CURRICULUM.md) is done directly
   in Supabase Studio. A richer exercise-builder form (per exercise type) is the natural next
   admin feature once there's more than one admin actively authoring content.
4. **`delete-account`'s rate limiter is in-memory**, resets on Edge Function cold start. Fine at
   2-100 users; swap for a persistent store (Postgres table or a KV) before any larger rollout.
5. **No hosted Supabase project exists.** Everything has been verified only against a local
   Supabase stack. docs/DEPLOYMENT.md lays out the steps for a first real deployment, none of
   which have been executed.

## Content roadmap

Weeks 1-6 of the A1 plan are fully authored and published (docs/CURRICULUM.md). Weeks 7-16 exist
as placeholders so the roadmap is visible, but have no lesson content. Writing weeks 7-16 (and,
longer term, A2/B1/B2) is the largest remaining content task and doesn't require any code change
-- just new rows following the schema documented in docs/CURRICULUM.md.

## Reasonable next features (not started)

Roughly in order of value for a small private beta, not in order of effort:

- **Push/email notifications** for upcoming partner sessions and due flashcard reviews
  (`notifications` table already exists and is populated for in-app display; there is no delivery
  mechanism beyond the in-app list yet, intentionally, since any notification-sending service is
  either paid or requires its own account setup the brief says not to do unprompted).
- **Richer admin content authoring** (see limitation 3 above).
- **A proper offline queue** (see limitation 2 above).
- **Exercise-grading Edge Function** (see limitation 1 above), if this app is ever used somewhere
  the stakes are higher than private self-study.
- **Automated backups** for a hosted project -- currently documented as a manual `supabase db
  dump` step in docs/DATABASE.md, not automated.

## Explicitly out of scope (per the original brief, not oversights)

No payments/monetization, no public user discovery or stranger matching, no built-in video
calling, no general chat (only structured session feedback and shared prep within a private
group), no voice-recording storage, no claim that this curriculum equals official CEFR
certification. These are permanent design decisions, not gaps to fill later.
