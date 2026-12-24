# Roadmap

What's genuinely done, what's genuinely not, and what the recommended next steps are. See
docs/PRD.md for the full status table against the original brief's requirements; this document
focuses on *why* each gap exists and what closing it would take.

## Known limitations carried forward from this build (see docs/SECURITY.md/ARCHITECTURE.md for detail)

1. **Answer keys are visible to learners.** `exercises.correct_answer` ships to the browser.
   Migration 00031 regrades persisted objective attempts in the database, but visible keys mean
   this remains low-stakes practice rather than a secure exam. Removing key visibility would
   require a separate server-controlled question-delivery design; it is outside this release.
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
5. **Superseded, kept for history -- a hosted Supabase project now exists and has real learners.**
   This used to say no hosted project existed; per docs/DEPLOYMENT_CHECKLIST.md, the app went live
   at `https://deutsch.fayajnakib.com` on 2026-12-19. The practical consequence that actually
   matters now: almost all of this session's curriculum/architecture work (everything in
   docs/CURRICULUM.md's 2026-12-20 dated sections) has so far only been verified against a local
   Supabase stack, same as always, but the hosted project cannot simply be re-seeded the way a
   local one can -- see docs/DEPLOYMENT.md's "Applying curriculum recovery to an existing
   database" section and [the release procedure](./RELEASE_READINESS_2026-12-23.md).
   Recovery uses 00046/00047 after migrations through 00048, not the superseded 00041 entry point.

## Content roadmap

**Updated 23 December 2026:** the local path has 18 units (0–17), 60 lessons, 371 exercises,
230 shared vocabulary rows and eight assessments. Four Unit 0 lessons and a diagnostic support
absolute beginners; 22 transfer lessons add practice across all original units. Two Unit 14
lessons remain optional stretch tasks. See [the pedagogical audit](./CURRICULUM_RECOVERY_2026-12-23.md).
These changes are verified locally, not deployed. A2/B1/B2 content remains unimplemented.

See docs/A2_B2_ROADMAP.md for a thematic outline of what A2 would cover (planning only, no content
written).
Also still not done: a qualified German teacher or native speaker has not reviewed any of this
content (docs/CURRICULUM.md's recommendation, repeated at every content-authoring pass so far).

## Reasonable next features (not started)

Roughly in order of value for a small private beta, not in order of effort:

- **Push/email/in-app notifications** for upcoming partner sessions and due flashcard reviews
  (a `notifications` table with RLS already exists -- invitation/session_reminder/assignment_ready/
  review_due/group_update/admin_notice types -- but, confirmed by grep across `src` and
  `supabase/migrations` 2026-12-21, nothing anywhere inserts into it and no UI reads from it; the
  one hit in `src/lib/queries/account.js` is just the table's name in the account-data-export/
  deletion list. Deliberately not built out this session: a permanently-empty list is not a
  feature, and wiring only one side -- e.g. a UI with nothing to populate it, or vice versa -- would
  be exactly the "nonfunctional interface" the brief says not to introduce. Needs both a delivery/
  population mechanism *and* an in-app list, as one piece of work, not two separate ones).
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
