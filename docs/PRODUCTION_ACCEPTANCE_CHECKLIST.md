# Production acceptance checklist: release 00049–00051 + interactive teaching

Use this **after** an approved production release (docs/PRODUCTION_PREFLIGHT_2026-12-27.md,
section 7), in order. Record each result as ✓ / ✗ with a note. A ✗ in any **Blocking** row
means stop and follow section 8 of the preflight document (rollback and forward-fix).

## Rules for this checklist

- Use **dedicated acceptance accounts only**, for example two new addresses on a domain you
  control, invited through the admin beta-invitation flow. Never sign in as an existing learner,
  and never submit answers or change progress on a real learner's account.
- An existing learner's access is checked either by that learner or by **read-only** queries
  (step 3). Nothing in this checklist writes to existing learners' rows.
- Database checks use read-only transactions only:
  `npx supabase db query --remote --read-only -f <file>`.
- Note the time you start. Rows created by the acceptance accounts are expected; all other learner
  counts must match the pre-release record.

## Checks

| # | Area | How to check | Expected | Blocking |
|---|---|---|---|---|
| 1 | Correct frontend commit | Netlify → Deploys → the published deploy's commit ref | The release-candidate hash recorded in the preflight document | Yes |
| 2 | Migrations | `npx supabase migration list --remote` | 00049, 00050, 00051 applied remotely; nothing pending | Yes |
| 3 | Learner records preserved | Run the inventory query (preflight document, appendix A) read-only and compare with the pre-release record | auth users, enrollments, lesson_progress, exercise_attempts, flashcards, flashcard_reviews, assessment_attempts, assessment_answers unchanged (apart from acceptance-account rows) | Yes |
| 4 | Curriculum state | Same query | 18 modules, 60 lessons, 372 exercises, 230 vocabulary, 27 competencies, 21 prerequisites, 16 grammar patterns, 8 assessments, 47 questions; 0 prompts starting "Komplettiere: "; 0 duplicate (lesson, type, prompt) | Yes |
| 5 | Exercise identity | Appendix B query | Every exercise id referenced by a learner still exists; exercise_prompt_aliases has 20 rows (40 if the release step was run twice) | Yes |
| 6 | Authentication | Sign in and out with acceptance account 1; password reset email arrives | Works; no console errors | Yes |
| 7 | Existing learner access | Ask one existing learner (or the owner on their own account) to sign in and open Progress. Do not act for them | Their earlier progress and assessment history are shown | Yes |
| 8 | Alphabet matrix | Acceptance account → Dashboard → Start lesson (Unit 0, lesson 1) | One grid of 30 tiles A–Z, Ä, Ö, Ü, ß; Normal/Slow; Play all letters | Yes |
| 9 | German audio | On a device with a German voice: tap A, E, I, J, V, W, Y, Ä, ß; Play all; Stop; leave the page during Play all | German letter names; Stop is immediate; audio stops on navigation. On a device without a German voice the "No German voice…" note shows and nothing plays | Yes (on at least one checked platform) |
| 10 | Number matrix | Unit 0, lesson 2 | 0–20 grid; playback as in row 9 | Yes |
| 11 | Lesson navigation | Complete a few activities, reload mid-lesson, go Back to curriculum and return | Answers saved; resumes where left; Continue and Back work | Yes |
| 12 | Assessment submit and feedback | Acceptance account takes "Already Know the Basics?" (week 4) with some wrong answers | Results page with answer review and correct answers; "Assessment submitted" toast; Retake and review links usable | Yes |
| 13 | Server-side score integrity | Appendix C query for the acceptance account's attempt | total_score and auto_score equal the sums of its stored answer scores; auto_max_score = 10, max_score = 35; Progress shows "Auto-graded x/10 · y/35 points incl. self-ratings" | Yes |
| 14 | Duplicate-submission protection | Double-click Submit on a second attempt; reload the results page; press browser Back and submit again | Exactly one graded attempt per submission; earlier graded attempt unchanged (Appendix C) | Yes |
| 15 | Mobile layout | Phone or DevTools at 320 px and 390 px widths: lesson, alphabet grid, results page | Nothing cut off; bottom navigation opaque enough that page text does not show through its labels; hosting badge does not cover controls | Yes |
| 16 | Dark and light themes | Toggle the theme on lesson, results and Progress pages | Readable in both; bottom navigation readable in both | No (fix forward) |
| 17 | PWA / service worker | Desktop and phone that had the site open before the release: reload once, then once more | New version (alphabet grid present); DevTools → Application → Service workers shows an activated worker; offline reload shows the cached shell | No (fix forward) |
| 18 | Security headers | `curl -sI https://<production-site>/` and `curl -sI https://<production-site>/learn` | The 6 headers from netlify.toml are present: Content-Security-Policy (value as in netlify.toml), X-Content-Type-Options nosniff, Referrer-Policy strict-origin-when-cross-origin, Permissions-Policy, X-Frame-Options DENY, Strict-Transport-Security max-age=31536000 | Yes |
| 19 | CSP in practice | DevTools console open during rows 8–14 | No "Content Security Policy" / "Refused to…" messages; Supabase requests succeed | Yes |
| 20 | Console and network | DevTools console and network tab during rows 6–14 | No uncaught errors; no unexpected 4xx/5xx (a 401 before sign-in is expected) | Yes |

## Afterwards

- Keep or delete the acceptance accounts deliberately (Settings → delete account removes their
  rows) and note which.
- Record the results, the time and the deployed commit hash in the preflight document's
  "Acceptance results" section.

## Appendix: read-only queries

Appendix A is the inventory query in docs/PRODUCTION_PREFLIGHT_2026-12-27.md (appendix A).

**B. Identity**

```sql
select
  (select count(*) from public.exercise_attempts ea where not exists (select 1 from public.exercises e where e.id = ea.exercise_id)) as orphan_exercise_attempts,
  (select count(*) from public.assessment_answers aa where not exists (select 1 from public.assessment_questions q where q.id = aa.question_id)) as orphan_answers,
  (select count(*) from public.exercise_prompt_aliases) as prompt_aliases,
  (select count(*) from (select lesson_id, type, prompt from public.exercises group by 1, 2, 3 having count(*) > 1) d) as duplicate_exercises;
```

**C. Score integrity for one acceptance account** (replace the email; returns no other learner's data)

```sql
select a.id, a.status, a.total_score, a.max_score, a.auto_score, a.auto_max_score, a.submitted_at,
       (select coalesce(sum(x.score), 0) from public.assessment_answers x where x.attempt_id = a.id) as answers_sum,
       (select coalesce(sum(x.score), 0) from public.assessment_answers x join public.assessment_questions q on q.id = x.question_id
         where x.attempt_id = a.id and q.grading_mode = 'auto') as auto_answers_sum
from public.assessment_attempts a
join auth.users u on u.id = a.user_id
where u.email = 'ACCEPTANCE-ACCOUNT@your-domain'
order by a.started_at;
```
