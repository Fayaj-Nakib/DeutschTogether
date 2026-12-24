# Curriculum recovery and pedagogical review — 23 December 2026

This is the current local recovery procedure. It supersedes the older 00041/00044 rehearsal
and deployment claims in DEPLOYMENT.md. Production was not queried or changed in this work;
the production observations are the independent review supplied by the user.

## Recovery design

00041 assumed one or two lessons in every existing module and three existing assessments.
00044, present as an uncommitted draft at the start of this work, filled empty modules but
still could not repair a partially filled module, a lesson missing exercises/vocabulary,
an assessment missing questions, or every publication-state mismatch. Neither is the
recommended recovery entry point.

00046 defines `reconcile_a1_curriculum()`, an operator-only SECURITY INVOKER function.
It installs no content until explicitly called. Its frozen canonical snapshot comes from
the committed seed plus the draft Unit 0 in 00045; 00047 subsequently corrects and expands it.
The snapshot is in `tests/fixtures/canonical-curriculum.json`; its reproducible generator is
`scripts/generate-curriculum-reconciliation.mjs`. Do not regenerate an applied migration.

The reconciler handles individual rows, maps canonical UUIDs to existing UUIDs, repairs
publication states, remaps embedded flashcard vocabulary IDs, and restores all assessments,
questions, resources, prerequisites, competency tags and grammar tags. Original lesson IDs
and exercise IDs survive the split. Seven explicitly identified historical explanation titles
are aliases of canonical explanations, avoiding duplicate teaching cards. An ambiguous
natural key or unrecognised course stops the transaction. Curriculum table locks serialize
simultaneous operators and content edits. No learner table is written and no content row is
deleted. Unknown extra content remains; it requires review if totals differ from the reference.

The snapshot does not award retrospective competencies or mastery for newly added content.
Existing completion records remain historical records, not claims that learners completed
new exercises. Existing exercise attempts keep their recorded responses/scores; their displayed
content reflects the corrected canonical exercise. Keep the pre-transition backup for historical
content wording as well as recovery.

## Canonical counts

| Dataset | Units | Lessons | Exercises | Shared vocabulary | Competencies | Prerequisites | Grammar patterns | Assessments |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Existing redesigned Units 1–17 | 17 | 34 | 187 | 207 | 27 | 21 | 16 | 7 |
| Recovery snapshot including initial Unit 0 | 18 | 37 | 209 | 224 | 27 | 21 | 16 | 8 |
| Expanded path after 00047 | 18 | 60 | 371 | 230 | 27 | 21 | 16 | 8 |

Two employment-application lessons are optional stretch work. There are 58 lessons in the
default path, or 54 if the learner elects to omit the four foundation lessons. These counts
describe material, not certification of A1 proficiency or a promise of sufficient learning hours.

## Pedagogical basis and scope

The [Goethe A1 objectives](https://www.goethe.de/ins/de/en/m/uun/dln/da1.html) frame A1 around
short, familiar communication with a cooperative interlocutor, simple texts and personal forms.
Its [example A1 course content](https://www.goethe.de/resources/files/pdf315/a1-panorama---description-of-course-content.pdf)
includes alphabet use, numbers, everyday transactions, time, invitations, housing, travel and
weather. These are coverage references, not copied exercises or a mandated grammar syllabus.
The [Council of Europe phonology guidance](https://www.coe.int/en/web/common-european-framework-reference-languages/phonological-competence)
emphasizes intelligibility rather than eliminating an accent. The learning design below is an
implementation judgement informed by those sources, not an endorsement by either institution.

Unit 0 now offers four 15–18 minute lessons: alphabet/name spelling, numbers 0–20,
greetings/repair, and sounds/spelling. Letter names have browser audio; phrase examples and
vocabulary have audio controls. Sound work explicitly distinguishes letter names from sounds,
introduces w/z/sch/ei/ie/ch, explains umlaut articulation, ß/ss and capitalization, and uses
listening discrimination plus spoken name spelling. Six sound-example words enter the existing
vocabulary/SRS queue. No alphabet-recitation gate exists: Unit 1 is always accessible.

The optional five-item starting diagnostic checks letter recognition, a genuinely auditory
number, spelling/repair language, ß and a self-assessed spoken task. It is guidance, not a
validated placement exam. The number is no longer printed in the question. Skipping foundations
is a reversible, owner-only planning preference; it cannot generate mastery or competency
evidence. It affects future daily assignments, retaining today's saved assignment and history.

Every new transfer lesson uses a short English explanation, worked German example, one guided
retrieval task, new listening and reading details, then independent writing and speaking prompts.
Answers are rotated across objective choices. New productive prompts intentionally omit model
answers, so they require transfer rather than copying. Speaking/writing evidence remains
self-assessment unless a genuine partner assesses it. Listening transcript use remains visible
to the existing supported-versus-independent evidence system. Existing prerequisite edges are
retained; new primary tags identify the skill actually elicited, not every skill associated with
the unit. Grammar exercises continue to feed grammar retention.

## Unit-by-unit audit and response

The numbers below are actual database unit numbers, not the older conceptual numbering in
A1_SYLLABUS.md. Original lesson/exercise identities are preserved. Each row considers foundation,
load, sequencing, German examples, receptive/productive evidence and reinforcement.

| Unit | Finding and implemented response | Independent application and spiral |
|---|---|---|
| 0 Basics | Alphabet-only entry was absent; draft diagnostic leaked audio answers and inverted the ß question. Corrected both; added a separate sounds lesson to reduce overload. | Name spelling, number recognition, vowel contrasts and repair; optional diagnostic and plan bypass. |
| 1 Greetings | Register and noun capitalization need explicit support; conversation repair was absent in production. Restore repair and add a formal/informal encounter. | New name in audio, surname on a card, fictional name card and two spoken registers; SI1/SI7 recur later. |
| 2 Origins/languages | Distinguish origin, residence and language; do not assume these coincide. | Different city/country in new audio, language reading, three personal-information sentences and follow-up questions. |
| 3 Numbers/personal details | Digits, dates and larger numbers were too compressed. Add telephone/form transfer, a calendar lesson and a separate 21–1000 number-building lesson. Month list is a reference, not a memorization gate. | New telephone sequence, form fields, day-first dates, hundreds and number read-back; supports prices/time/appointments. |
| 4 Café | Case terminology can overwhelm a first transaction. Teach ordering chunks and a polite correction first. | A different order and menu, short written order and correcting a wrong drink; price retrieval from Unit 3. |
| 5 Shopping | Clothing alone is narrow; quantity and shopping-list tasks were missing. Add size/price transfer plus a food-quantity lesson. | New prices, missing list item, quantity in audio, written list and spoken purchase; articles/plurals in useful chunks. |
| 6 Routine/time | Separable verbs plus long narratives overload beginners. Use a two-event routine and one time per task. | New timetable and audio, three-sentence day, spoken time checking; supports later past-tense work. |
| 7 Directions | Long routes should follow two-step instructions, not precede them. Reinforce repair and sequence words. | New route audio, sign reading, two written directions and route confirmation using desk objects if alone. |
| 8 Transport | Separate departure, arrival and platform before multi-change journeys. | Different platform announcement and board, a three-detail travel message and ticket roleplay. |
| 9 Family | Possessive forms and pronouns need manageable chunks; allow fictional households. | Different family details in audio/text, short description, follow-up questions; revisits names and residence. |
| 10 Housing | Description alone does not cover accommodation needs. Add room enquiry and a separate hotel comparison. | New room/advert details, breakfast inclusion, booking message and price confirmation. |
| 11 Appointments | Confirm both date and time; explicitly model declining and offering an alternative. | New availability audio/message, cancellation writing and negotiated appointment; revisits Unit 3 dates. |
| 12 Everyday needs/health | Symptoms and reflexive grammar can exceed an immediate A1 need. Prioritize simple symptom chunks and an appointment request. | New symptom/notice, short request, spoken time repair. Language practice makes no medical recommendations. |
| 13 Work/study | Differentiate studieren/lernen/arbeiten; support learners not currently working. | New field-of-study audio/workplace text, fictional description and clarification of an unfamiliar profession. |
| 14 Formal communication | Full job applications are an inappropriate default A1 burden. Keep the two originals as optional stretch lessons; daily sequence uses the new short practical-email lesson. | A different course-office message, brief enquiry with greeting/question/closing and a spoken availability enquiry. |
| 15 Past experiences | Broad participle inventories can obscure communication. Teach a few high-frequency chunks before expansion. | New audio/text details, two short past-tense sentences and a spoken follow-up; routine vocabulary is retrieved again. |
| 16 Cumulative review | A long narrative is not the only credible culmination. Add an integrated visit-planning scenario. | New meeting point/date, four-detail invitation, transport question, ordering and changed-detail confirmation. |
| 17 Leisure | Hobbies should be usable early; no reason to demand weil word order for a first invitation. Add simple invitation transfer and weather/outing practice. | New activity/weather details, short invitation and negotiating an alternative. Unit remains freely accessible earlier in the path. |

Existing seven assessments remain checkpoints/practice, supplemented by the foundation diagnostic
and the new cumulative transfer scenario. A1 does not become sufficient merely by increasing
lesson count: longer listening, varied speakers, repeated interaction over days, and outside
feedback remain necessary. The app links outside providers instead of copying their materials.
Learners should revisit transfer tasks with changed details and use the due-review queue between
sessions; the system does not yet generate a limitless bank of unseen tasks.

## UX objectives

- One primary lesson action on a new learner's dashboard, with an honest zero-evidence state.
- Use the preferred display name without guessing which part is a first name; no repeated name entry at onboarding.
- Group curriculum vocabulary by unit while keeping cross-unit search and custom vocabulary.
- Show actual Unit 0–17 numbers, an explicit starting-point choice and optional stretch labels.
- Empty review queue leads directly to learning or vocabulary rather than implying failure.
- Reserve 72px below mobile navigation for a hosting badge; toasts sit above navigation.
  The regression uses a visible 170×48px badge fixture at bottom-right, not Netlify internals.

## Deployment — only after explicit approval

Follow [the current release procedure](./RELEASE_READINESS_2026-12-23.md) for the full backup/restore gate and exact actions. Apply migrations
through 00048 before invoking either recovery function. In an interactive operator psql
session run `\i supabase/verification/reconcile_review.psql`. It runs both procedures and
all acceptance/preservation checks inside one transaction and deliberately contains no
COMMIT. Review the successful results, then separately COMMIT; otherwise ROLLBACK.
Do not publish the frontend before this database gate completes. No production seed/reset,
old 00041/00044 invocation, hosting change or unapproved push is part of the procedure.

## Verification record

The reproducible regression is `node scripts/test-curriculum-reconciliation.mjs`; it only addresses the hard-coded local Docker
container and wraps each fixture in a transaction ending in ROLLBACK. The historical fixture
uses Git's original `2c650fb` seed followed by the actual later content migrations, rather than
deleting half of the redesigned content and calling that production.

The fixtures cover six published lessons/ten planned empty modules/two assessments, a partial
00041 transition with missing questions/exercises/vocabulary and draft states, the fully
expanded database, and a fourth scenario with damaged/missing expanded exercise content.
Checks compare every canonical content field through remapped identities, preserve every existing
content ID (including the identity of existing sentence tasks), compare learner records
before/after, and compare each procedure twice plus the combined deployment sequence twice.
Representative records include two accounts, enrollments, in-progress and mastered lessons,
exercise attempts, custom vocabulary, flashcards/reviews, a daily assignment and assessment answers.

Initial implementation results (superseded by the final complete-suite results in [the current release procedure](./RELEASE_READINESS_2026-12-23.md)):

- All migrations through 00048 and the canonical local seed applied successfully.
- Recovery regression: all four scenarios passed canonical parity, existing-ID preservation,
  learner-record equality and repeat-execution checks. The two historical scenarios restore
  exactly 37 lessons/209 exercises before expansion to 60/371.
- Unit/integration: **188 passed, 30 files**, final run 143.23 seconds. This includes RLS,
  cross-user preference protection, operator-procedure restrictions, planner progression,
  competency evidence, retention, authentication and account privacy checks.
- Full Chromium desktop/mobile browser run: 83 passed, one intentional mobile-only skip,
  two failures from the old new-user greeting assertion. After correcting that assertion,
  all **27 applicable targeted browser tests passed** (one desktop skip), including both failed
  cases, all seven axe screens in both viewports, foundation selection/audio diagnostic,
  320px overflow, grammar review, vocabulary/flashcards and badge clearance. There are no
  unresolved browser failures; this is a full run plus a targeted rerun, not a claimed second
  full green run.
- After the final spelling-example and diagnostic-guidance corrections, the foundation
  browser file passed again: **3 passed, one intentional desktop skip** (44.9 seconds).
- ESLint and static export passed; Next generated 20 static pages with no request-time server
  routes. Existing CRLF files pass `git -c core.whitespace=cr-at-eol diff --check`.
- Desktop/mobile dashboard, foundation diagnostic and mobile badge screenshots were inspected.
  The clean-data dashboard shows 27 competencies. Artifacts are under `test-results/` and are
  regenerated by `tests/e2e/foundations-recovery.spec.js`; this is visual inspection and layout
  assertions, not a pixel-baseline comparison or a physical-device audio test.
- Acceptance queries confirmed 18 published units, 60 lessons, 371 published exercises,
  230 shared vocabulary rows, 27 competencies, 21 prerequisites, 16 grammar patterns and
  eight assessments. No empty lesson, unpublished lesson/exercise or broken embedded vocabulary
  reference was found. All six printed Data-API-role checks for the two recovery functions
  returned false (and the strict assertion block verified all 12 role/function pairs across
  all four maintenance functions).

Reproduce in this order, against local Supabase only:

```sh
npx supabase db reset --local
node scripts/test-curriculum-reconciliation.mjs
node scripts/test-release-gate.mjs
npm run test
# Integration fixtures can leave extra test competencies: reset before canonical visual review.
npx supabase db reset --local
npm run lint
npm run build
npm run serve
# In a second terminal, while the local static server is running:
npm run test:e2e
```

Test files run sequentially because registration-mode tests change a shared settings row;
running the open-registration test alongside the invitation-gate test caused a fixture
race. No authorization policy was weakened to resolve it.

Known limits: production is uninspected; the fixture represents the supplied review plus Git
history, not a production dump. Browser speech synthesis quality and German voice availability
depend on the device; no paid audio service or automatic pronunciation grade is used. A human
German teacher has not validated the entire expanded corpus or its time estimates. Speaking and
writing self-reports are not independent certification. The actual hosted badge must still be
checked after an approved deployment; the local fixture verifies clearance for a stated size.
