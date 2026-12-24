# Product Requirements Document -- DeutschTogether

**23 December 2026 release status:** current curriculum counts, verification results and
deployment instructions are in [the current release procedure](./RELEASE_READINESS_2026-12-23.md). Dated counts and transition
rehearsals below are historical; 00041/00044 are not the current recovery entry point.


## 1. Purpose and audience

A free, non-commercial German learning app for:

- Two complete beginners learning German together.
- Classmates joining from a German course starting 2027-01-08.
- A private beta of roughly 2-100 learners.

Supports both solo study and small, invite-only group practice. No ads, no payments, no paid
third-party APIs, no public profile discovery.

## 2. Core principles (from the original brief, section 3)

- Develop speaking, listening, reading and writing; grammar, vocabulary and pronunciation.
- Independent progression per learner; practical communication over theory.
- Private friend/classroom groups, never stranger matching.
- Active recall, spaced repetition, practice testing.
- Fully usable without any AI provider.
- Mobile-first, accessible, responsive.
- Personal data and learning records stay private by default.

## 3. What is implemented (MVP)

| Area | Status |
|---|---|
| Auth (signup/login/logout), onboarding, profile & preferences | Done |
| Personal dashboard with real queries (no fabricated stats) | Done |
| Curriculum hierarchy: Language -> CEFR level -> Course -> Module -> Lesson -> Exercise | Done |
| 16-week A1 roadmap seeded; weeks 1-6 fully authored and published | Done |
| Weeks 7-16 | Seeded as `planned` placeholders, clearly marked, no content yet |
| Daily planner (client-generated, timezone- and DST-aware, no punitive streaks) | Done |
| Exercise types: multiple choice, fill-in-blank, sentence order, reading/listening comprehension, writing prompt, speaking prompt, flashcard set | Done |
| Spaced repetition (SM-2 variant), flashcard review UI | Done |
| Vocabulary library + custom learner vocabulary | Done |
| Private, invite-only study groups; secure token invitations; roles; leave/block/report | Done |
| 45-minute structured partner session scheduling, RSVP, private feedback | Done |
| Weekly assessments with weighted scoring, auto + self-graded questions | Done |
| Progress / mistake log / assessment history page | Done |
| Resource library linking to DW Nicos Weg, Goethe-Institut, VHS-Lernportal, Easy German, Netzwerk neu, dictionaries | Done |
| Admin dashboard: publish/unpublish content, reports review, resource management, anonymised metrics | Done (content authoring of new exercises' JSON is via Supabase Studio, not a rich admin UI -- see docs/ROADMAP.md) |
| Data export (JSON) and account deletion (via Edge Function) | Done |
| PWA (installable, offline app-shell, no offline data sync) | Done |
| Dark mode | Done |
| RLS-backed authorization, verified by an automated test suite with 2 learner accounts + 1 admin | Done |

## 4. Explicitly out of scope for this MVP

- Official CEFR certification (the app never claims to issue one).
- AI-based or server-validated pronunciation grading (browser TTS/self-assessment only).
- Built-in video calling or general-purpose private chat.
- Public user search, stranger matching, location sharing.
- Any payment, subscription, or ad integration.
- Scraping or redistributing third-party course content.

## 5. Primary user flows

1. **Onboarding**: sign up -> set level, goals, schedule, timezone -> auto-enrolled in A1 course.
2. **Daily study**: dashboard shows today's lesson (or next incomplete one) + due flashcards;
   Learn page renders the lesson's exercises in order with immediate feedback.
3. **Group practice**: create a private group -> generate a single-use, expiring invite link ->
   invitee previews and accepts -> both can schedule a 45-minute structured session.
4. **Assessment**: take a weekly assessment; objective questions auto-grade, writing/speaking are
   self-assessed against a rubric and reference answer.
5. **Admin**: publish/unpublish courses, modules and lessons; moderate reports; curate resource
   links; view anonymised usage counts.

## 6. Success criteria for the initial private beta

- The two initial learners and their classmates can complete weeks 1-4 end-to-end on mobile and
  desktop without a server account being compromised or another learner's data being exposed.
- Zero recurring cost: static hosting free tier + Supabase free tier.
