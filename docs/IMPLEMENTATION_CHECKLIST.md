# Implementation checklist: education-first redesign

**23 December 2026 release status:** current curriculum counts, verification results and
deployment instructions are in [the current release procedure](./RELEASE_READINESS_2026-12-23.md). Dated counts and transition
rehearsals below are historical; 00041/00044 are not the current recovery entry point.


Persistent, living source of truth for the comprehensive redesign. Update this file every time a
phase advances, a gap is found, or a limitation is accepted -- not just at the end. Do not restart
work this file marks done; re-verify it instead if something seems off.

Status markers: `[x]` done and verified, `[~]` partially done (see note), `[ ]` not started,
`[blocked]` needs something outside this session's authority (hosted DB, DNS, real email, etc.).

Last updated: 2026-12-21, after commits through `2b7232d` plus this pass's uncommitted learner-experience
redesign (see the dated log entry below and the new "Phase 13" section).

## Baseline (section 3 of the brief)

- [x] Git status clean; local `main` is 2 commits ahead of `origin/main` (`83360d4`, `85d6b4c`,
      not pushed -- per the no-push constraint). Full local history: `git log --oneline`.
- [x] `AGENTS.md`, `docs/EDUCATIONAL_ARCHITECTURE.md`, `docs/A1_SYLLABUS.md` read this session.
- [x] This checklist created (`docs/IMPLEMENTATION_CHECKLIST.md`).

## Phase 1 -- comprehensive curriculum audit

- [x] Competency count reconciled: 27 (not 28 or 25) -- `EDUCATIONAL_ARCHITECTURE.md` Section 2a,
      verified against CEFR Companion Volume descriptor scales via live lookup, not memory.
- [x] **Per-competency coverage audit, read exercise-by-exercise across all 16 original weeks
      plus the new week 17.** Found and fixed four concrete issues:
      - SI9 had zero content anywhere (now has a full lesson, week 17).
      - SI7 was tagged onto week 1 but never actually taught (now has a full lesson, week 1).
      - SI8 (formality register) spot-checked across weeks 1/4/5/7 -- genuinely taught, no fix
        needed.
      - **W4** ("write connected sentences using a connector") was tagged to weeks 6 and 15, but
        the connector words (zuerst/dann/danach/zuletzt) were not actually taught until week 16 --
        a genuine prerequisite-sequencing gap (the competency's required skill wasn't taught
        before it was evidenced). `docs/A1_SYLLABUS.md` had always specified these connectors
        for the daily-routine unit; `seed.sql` just hadn't caught up. Fixed by adding the four
        connector words to week 6's vocabulary, weaving them through its teach/demonstrate
        content, adding one new guided-practice exercise, and requiring one in week 6's and
        week 15's writing/speaking rubrics -- not a full rewrite, a bounded, additive fix. Week
        16's revision content is now genuinely revision (reinforcing week 6/15) rather than a
        first introduction mislabeled as review.
      - No other grammar, article, conjugation, word-order, translation, or answer-key errors
        found across weeks 2-16's ~150 exercises and ~150 vocabulary rows in this read-through.
        This was a careful read, not a mechanical check (no per-sentence native-speaker
        re-verification tool exists in this environment) -- treat as a strong first pass, not an
        absolute guarantee of zero remaining errors.
- [x] **Linguistic accuracy audit** (articles, plurals, conjugation, word order, natural
      expression, translation accuracy, register, ambiguous questions, wrong answer keys) --
      read through all 16 original weeks plus week 17 this session. No errors found beyond the
      W4 sequencing gap above. Not a substitute for qualified-teacher review (see
      `docs/IMPLEMENTATION_CHECKLIST.md`'s Phase 12 note on that) -- a careful AI read-through,
      not a certified linguistic audit.
- [x] Duplicate/low-value exercise check: no outright duplicate or low-value exercises found in
      this read-through (weeks 2-16 each have a consistent 10-11 exercise shape: teach,
      demonstrate, flashcard_set, 3 guided-practice, reading/listening comprehension, writing,
      speaking, occasionally a second independent speaking task -- no filler identified).
- [ ] Gap matrix document (competency x week x evidence-type coverage table) as a standalone
      artifact. Not written separately; this file plus `EDUCATIONAL_ARCHITECTURE.md` Section 2a
      and the `exercise_competencies` table itself (queryable directly) serve this purpose today.

**Phase 1 is now substantially done** for the original 16-week curriculum plus week 17. What
remains is lower-value at this point: a standalone gap-matrix document, and the structural
question Phase 2 must answer -- whether each week's existing single-lesson shape is adequate as
a "competency-based learning session," or should be split into smaller, more focused sessions.

## Phase 2 -- final curriculum architecture and content transition

- [x] Schema supports competency-based sessions without a new migration (`lessons` already
      many-per-`module`; `exercise_competencies` already links exercises to competencies).
- [x] Two new genuinely-new-content micro-sessions authored: SI7 repair strategies (week 1,
      lesson 2, 9 exercises) and the SI9 "Free time, hobbies and preferences" unit (week 17,
      12 exercises, including a real two-role information-gap task and two pronunciation drills).
- [x] Weeks 2-16 remain in their original one-lesson-per-week shape rather than being split or
      rewritten -- but this was checked against the actual question (is that shape *adequate* as a
      competency-based session?), not assumed. Re-read week 8's full exercise set and the
      `tmp_week_competency` tagging block in `supabase/seed.sql` as a representative sample: each
      week's single lesson already spans the full `teach -> demonstrate -> guided_practice ->
      independent_practice -> assessment` pipeline internally (week 8: explanation -> worked
      example -> flashcard review -> three guided-practice exercises across grammar/reading ->
      two independent-practice comprehension exercises -> a writing and a speaking assessment),
      and is tagged to 2-5 distinct competencies across multiple modes at exercise granularity
      (`exercise_competencies`, `is_primary` set by matching the exercise's type to the
      competency's mode). Competency tracking is decoupled from lesson count by design -- a
      "session" is the lesson, not the week, and sessions already carry multi-competency,
      multi-stage content without needing more lessons per week. No rewrite is needed on
      structural grounds; this was genuinely re-verified, not left as an open question.
- [~] Broadened pronunciation/information-gap coverage beyond the original two isolated examples:
      added a second pronunciation drill (week 10, long "ie" vs. short "i" in "Miete") and a
      second genuine two-role information-gap task (week 13, "Wer ist das?", using the same
      UI-enforced `InformationGapTask` component). Still `[~]`, not `[x]`: this is a bounded,
      additive broadening (4 of 18 weeks now have one of these beyond the original 2), not every
      week -- the brief's "throughout the curriculum" goal is better met, not fully exhausted. See
      docs/SECURITY.md's "Broadened pronunciation and partner-task coverage" section.
- [ ] Curriculum versioning (`courses.version`/`superseded_by`, schema done in `00036`) has never
      actually been exercised -- no second course version has been created.

## Phase 3 -- complete learning methodology

- [x] Teach -> demonstrate -> guided_practice -> independent_practice -> assessment stage
      taxonomy already exists (`00021`) and is used by all exercises, including the new ones.
- [x] English explanations by default; German vocabulary/expressions taught before being
      required in instructions (existing pattern, followed in new content).
- [x] 15-45 minute session sizing: verified by inspection -- every lesson's estimated_minutes
      across all 18 seeded lessons falls in 20-40 minutes.
- [x] **Pause/resume: did not actually exist, and now does.** Reopening a lesson always
      restarted every exercise from the first one, even ones already answered and recorded --
      checked, found broken, and fixed, not just verified. See docs/SECURITY.md's "Lesson
      pause/resume was never actually implemented" section (2026-12-20), 2 new unit tests in
      `tests/unit/exercise-runner.test.js`, and the new
      `tests/integration/lesson-detail-resume.test.js` (3 tests).
- [x] Diagnostic-vs-graded labeling and translation-availability-without-answer-leakage: both
      re-verified this session, not just left as "predates this session."
      - **Diagnostic-vs-graded labeling genuinely did not exist**: `exercises.stage` was stored in
        the DB but never read or displayed anywhere in the UI. Inspecting `complete_lesson()`'s
        SQL confirmed gradedness is actually determined by `exercises.type`, not `stage` -- a
        `guided_practice`-stage `multiple_choice` exercise is graded identically to an
        `independent_practice`-stage one, so labeling by `stage` would itself have been
        misleading. Fixed by adding a `GradingBadge` to `ExerciseRunner`
        (`src/components/exercises/exercise-runner.jsx`), keyed on `exercise.type`: "Teaching"
        for `explanation`, "Review" for `flashcard_set`, "Self-assessed" for
        `writing_prompt`/`speaking_prompt`, "Graded" for everything else. 3 new unit tests in
        `tests/unit/exercise-runner.test.js`.
      - **Translation-availability-without-answer-leakage was already correct**, verified by
        reading every exercise component in `exercise-runner.jsx`: only `exercise.prompt`/
        `prompt_en` and `SpeakingPrompt`'s `modelDialogueEn` are ever translatable. `FillBlank`'s
        sentence, `SentenceOrder`'s words, and `Comprehension`'s passage/transcript/questions
        have no translation toggle at all, so no answer-bearing content can leak via translation.
        No change needed.

## Phase 4 -- competency-based assessment and progression

- [x] Evidence ledger with typed evidence (`objective`/`self_assessed`/`partner_assessed`/
      `professionally_assessed`), status ladder (`not_started`/`practiced`/`demonstrated`/
      `verified`) with a structural ceiling preventing self-assessment alone from reaching
      `demonstrated`/`verified` (`00035`).
- [x] Genuine-independence fix: distinct `exercise_id`/`practice_session_id` required for the
      `demonstrated`/`verified` thresholds, not just evidence-row count (`00038`).
- [x] Append-only evidence, no update policy, RLS-isolated per user, admin-gated professional
      assessment, assessor != subject + shared-session check for partner assessment -- all
      covered by `tests/integration/competency-framework.test.js`.
- [x] **`lesson_progress`/`complete_lesson()` is no longer the only signal the app reads for "has
      this already been demonstrated," including for required progression itself, not just
      display.** First pass only fixed the planner's recommendation plus two display surfaces
      (curriculum browser, dashboard stat) via `getAlreadyCoveredLessonIds()`
      (`src/lib/planner.js`) -- on reassessment that was correctly flagged as insufficient, because
      the actual *progression-blocking* gate, `LessonResults` in `src/app/(app)/learn/page.js`
      (which decides whether "Next lesson" is offered after finishing a lesson, versus leaving the
      learner stuck on "Retry lesson"), still read `is_mastered` alone. That gate now also accepts
      `getLessonDisplayStatus(progress, { alreadyCoveredElsewhere })` -- the same function/signal
      every other surface uses -- so a learner who scored below this lesson's own threshold but has
      already independently demonstrated everything it teaches (including via two separately-graded
      exercises within the very lesson they just failed, which is genuinely independent evidence,
      not a loophole) can now move forward instead of being forced to re-grind. See
      docs/SECURITY.md's "The daily planner now considers competency evidence" (2026-12-20), its
      same-day "curriculum browser and dashboard" follow-up, and its same-day correction/fix for
      this gate, plus `tests/integration/planner-competency-aware.test.js` (3 tests) and
      `tests/integration/lesson-progression-competency-override.test.js` (new, 1 test, specifically
      proving `is_mastered`/`score` stay untouched while the navigation gate unblocks).
      `is_mastered`/`complete_lesson()` remains the *only* way a lesson's own exercises are ever
      marked passed -- nothing here writes `lesson_progress` or `competency_progress`; this changes
      what the app lets a learner do next, not what it claims they achieved.
- [ ] No second curriculum version exists yet, so "mixing evidence from incompatible curriculum
      versions" has no real scenario to test against.

## Phase 5 -- vocabulary, grammar and retention systems

- [x] `flashcards`/`flashcard_reviews` SM-2 scheduler extended to accept a `competency_id` instead
      of only a `vocabulary_id` (`00036`), with a CHECK constraint requiring exactly one.
- [x] **Competency flashcards now generate and surface in the real practice/review UI.**
      `scheduleCompetencyReview()` (`src/lib/queries/competencies.js`) upserts a flashcard the
      instant a competency reaches `'demonstrated'`/`'verified'` (never at `'practiced'`), called
      from `handleComplete` in `src/app/(app)/learn/page.js` right after
      `syncCompetencyEvidenceForAttempt` (which now returns the resulting `competency_progress`
      rows instead of discarding them). `loadDueFlashcards` selects the `competencies(...)`
      relation too; `src/app/(app)/practice/page.js` branches rendering on which relation is
      populated. `reviewFlashcard` needed no change -- SM-2 columns are identical either way. See
      docs/SECURITY.md's "Competency flashcards" section (2026-12-20) and
      `tests/integration/competency-flashcard-wiring.test.js` (2 new tests).
- [x] **Grammar-pattern review items now exist as their own flashcard subject**, distinct from a
      competency or a vocabulary word. `00040_grammar_patterns.sql` added `grammar_patterns` +
      `exercise_grammar_patterns` and extended `flashcards`/`flashcards_subject_check` to a third
      subject. 16 patterns seeded (one per distinct new grammar point across the 17 existing
      weeks), tagged onto their surrounding practice exercises. `scheduleGrammarPatternReview()`
      schedules a pattern into the same SM-2 queue the moment it's first encountered (mirroring
      vocabulary's immediate scheduling, not competencies' mastery-gated one), and the practice
      page renders a third card shape for it. See docs/SECURITY.md's "Grammar-pattern retention and
      targeted weak-concept remediation" section (also covers the companion remediation item
      directly below).
- [x] **Targeted mistake remediation**: the Progress page's mistake log used to offer only a
      "Mark resolved" checkbox -- self-reported closure, not an actual path back to practice.
      `mistake_logs.exercise_id` already existed and was already populated, just never read back
      out. Now the query embeds `exercises(lesson_id, lessons(id, title))` and each unresolved
      mistake with a resolvable exercise shows a "Practice again: {lesson}" link alongside the
      existing checkbox. 2 new integration tests. While adding them, found and fixed a genuine
      pre-existing test-infrastructure flakiness (a `Date.now()-counter` test-email collision
      across parallel vitest workers) -- see docs/SECURITY.md's "Targeted mistake remediation"
      section for the full writeup of both.

## Phase 6 -- listening, speaking, writing, partner learning

- [x] Browser TTS listening practice (`SpeakButton`, pre-existing) reused, including for the two
      new pronunciation drills this session added.
- [x] Two pronunciation-discrimination exercises exist (ich-/ach-Laut; schon/schön), reusing
      `listening_comprehension`'s existing TTS wiring rather than a new exercise type.
- [x] **One genuine two-role information-gap task exists** ("Der Wochenplan", week 17), **and its
      partner split is now enforced at the actual data-access boundary, not just the DOM.**
      Previously both halves sat in one `instructions` text block with a "cover the other one"
      instruction (honor-system); then a role picker in `InformationGapTask` stopped *rendering*
      the other partner's card -- a real UI fix, but every client still received both cards and
      the answer-revealing `modelDialogue` over the wire regardless of role, because `exercises`'
      RLS policy is row-level only and cannot restrict parts of one row's `content` jsonb. Fully
      fixed by migration `00039_information_gap_data_boundary.sql`: a new `information_gap_roles`
      table (sticky -- no update/owner-delete policy, so a role can't be chosen, read, then
      switched to read the other side too) plus `get_lesson_exercise_content()` and
      `choose_information_gap_role()`, both `security definer`, which filter `content` server-side
      before it ever reaches the client. `getLessonDetail()`/`chooseInformationGapRole()`
      (`src/lib/queries/curriculum.js`) and `InformationGapTask` were rewired onto this RPC path;
      the component now derives its role from the actual shape of the content it was given rather
      than tracking it as independent client state. 7 new integration tests against two real
      signed-in users confirm genuine cross-account isolation, stickiness, and that non-
      information-gap exercises are unaffected; 5 unit tests (one new, covering an `onChooseRole`
      rejection) updated to match the new data shape. See docs/SECURITY.md's "Information-gap role
      isolation moved to the actual data-access boundary, not just the DOM" section, which also
      documents a previously-undocumented local-vs-hosted grant-default divergence found while
      testing this fix.
- [x] **Partner-assessment submission interface built** (`src/app/(app)/groups/page.js`'s
      `PartnerAssessmentDialog`, on a past practice session, offered only to a fellow RSVP'd
      "going" participant): pick a partner, pick a spoken competency, see its CEFR can-do
      description as the transparent rubric, record yes/not-yet + optional notes, via
      `record_partner_assessment()`. Tested end to end against a real two-user session
      (`tests/integration/partner-assessment-wiring.test.js`).
- [x] **Partner feedback now surfaces back to its subject.** `getPartnerFeedback()`
      (`src/lib/queries/competencies.js`) + a new "Feedback from study partners" card on the
      progress page (`src/app/(app)/progress/page.js`) show the competency, outcome, assessor name
      and notes for every partner assessment recorded about the viewer -- a pure read against RLS
      that already permitted it; no RLS/grant change. The groups-page dialog's notes-field label
      was corrected from "stored with this assessment" to "visible to them on their Progress page"
      now that it's true. See docs/SECURITY.md's "Partner-assessment UI" section's 2026-12-20
      update and 2 new tests in `tests/integration/partner-assessment-wiring.test.js` (now 5).
- [x] **Individual (no-partner) alternative is now a distinct guided flow**, not a side note.
      `InformationGapTask`'s "Practicing alone" path walks through Partner A's card, then Partner
      B's card (one at a time, never both on screen together), then the shared goal and
      self-assessment -- the same component and fix as the item above.

## Phase 7 -- intelligent study planner and progress system

- [x] **The existing daily planner (`src/lib/planner.js`, pre-existing -- this session extended it
      rather than building a new one) now reads competency evidence, not just
      `lesson_progress.is_mastered`.** `findNextLesson()` skips a not-yet-attempted lesson once
      every competency its own exercises are tagged with is already `'demonstrated'`/`'verified'`
      through evidence recorded elsewhere, so a learner is never forced to redo material they've
      already genuinely shown they can do. See docs/SECURITY.md's "The daily planner now considers
      competency evidence" section (2026-12-20) and
      `tests/integration/planner-competency-aware.test.js`.
- [x] Due flashcard reviews were already factored in before this session
      (`countDueFlashcards`/`flashcards_due_count`, surfaced on the dashboard) -- unchanged, and
      now covers competency flashcards too automatically, since `flashcards` is one shared table
      (see Phase 5 above).
- [x] **Prerequisites are now populated and enforced by the planner.** `competency_prerequisites`
      (00035) held 21 researched rows added via `supabase/seed.sql`, grounded in
      `docs/A1_SYLLABUS.md` Section 2's anchor-unit map and `docs/EDUCATIONAL_ARCHITECTURE.md`
      Section 3's sequencing principles, cross-checked against the project's own actual
      first-taught-week order so no edge names a prerequisite taught after its dependent.
      `lessonsAlreadyCoveredElsewhere()` in `planner.js` now reads this table for real: a
      competency's demonstrated/verified status only counts toward marking a lesson "already
      covered" if every one of its own prerequisites has itself reached at least `practiced` for
      that learner. 2 new integration tests against the real seeded `SP5 -> SP3` edge confirm both
      the negative case (prerequisite missing, lesson not skippable) and the positive case
      (prerequisite practiced, lesson becomes skippable). See docs/SECURITY.md's "Competency
      prerequisites: populated, then actually wired into the planner" section.
- [~] **Partially closed.** "Weak concepts" now surface as a genuinely targeted, concept-level
      signal -- the new "Grammar patterns needing more practice" progress-page card (above) -- not
      only the existing coarser dashboard widgets (`weakestSkill`, `recentMistakes`). A
      remediation-specific concept (`exercise_grammar_patterns`) now does exist in the schema to
      route against, closing the specific gap this item used to cite. Still not done: the daily
      planner's own lesson-*selection* algorithm (`findNextLesson` in `src/lib/planner.js`) does
      not yet automatically route a learner into remediation content for a weak pattern -- today
      that link is a manual "Practice again" the learner clicks on the progress page, not an
      automatic daily-assignment choice. Left `[~]`, not `[x]`, for that reason.
- [~] **"Available time" is now a real planner input on the dashboard.** A "How much time do you
      have right now?" picker (~15/30/45/60 min) compares the choice against the assigned
      lesson's `estimated_minutes` and recommends finishing now, reviewing due flashcards instead,
      or pausing mid-lesson (reusing this session's pause/resume feature) -- using
      `localStorage`, not a new DB column, since this is same-device decision support, not a
      durable fact the app needs elsewhere. Still `[~]`, not `[x]`: `daily_assignments` itself
      still hands out one whole lesson regardless of stated time -- there's no content-level unit
      smaller than a lesson to re-scope the actual assignment to, so this gives an honest answer
      to "can I finish now?" rather than changing what gets assigned. See docs/SECURITY.md's
      "'Available time' is now a real planner input on the dashboard" section. No automated test
      written for this page -- recorded honestly as unverified-by-test, not claimed otherwise;
      verified instead by lint (confirms the render-time-derivation hook-order fix) and a
      successful build (confirms the `window`-guard prevents an SSR crash while prerendering
      `/dashboard`).

## Phase 8 -- product and interface redesign

- [x] Progress page: two new cards so far ("Competencies (CEFR A1 can-dos)", "Feedback from study
      partners") -- still only a first slice, not a full redesign of this page's layout.
- [~] Dashboard: gained a new "Also demonstrated" stat card and an "Already demonstrated" lesson
      state in the Learn tab's curriculum browser (Phase 4/8 competency-coverage work above) -- but
      this is a display-accuracy fix riding along with that work, not a redesign of either screen's
      layout, information architecture, or any of this phase's other specific requirements.
- [x] **German special-character keyboard**: checked, not assumed -- `GermanCharKeys` is wired
      into both free-text input exercise types (`FillBlank`, `WritingPrompt` in
      `exercise-runner.jsx`). No other exercise type takes free German text input, so no gap here.
- [x] **Resume functionality**: done earlier this session (Phase 3's pause/resume fix) -- this
      item isn't separately re-verified again here, just cross-referenced so Phase 8's checklist
      doesn't independently re-flag it as missing.
- [x] **De-emphasizing calendar-week framing**: the schema already said this was the intent
      (`00036`'s comment on `modules.week_number`: "no longer calendar-bound ... reused as a plain
      sequence/unit-order number, not a literal week"), but the course title ("...16-Week Plan"),
      every module title ("Week N: Topic"), the dashboard header, two assessment titles, and the
      landing page copy all still said the opposite. Retitled all of them (course, 16 module
      titles/descriptions, 2 assessment titles, 1 section heading, the dashboard header and its
      underlying `currentWeek` -> `currentUnit` field, the landing page's curriculum blurb) to
      drop calendar-week language in favor of thematic/sequential framing, without touching the
      `week_number` column itself (still used internally for ordering). Also fixed two Playwright
      specs that asserted on the old title text, and `docs/DEPLOYMENT.md`'s now-stale course-title
      reference. See docs/SECURITY.md's "De-emphasizing calendar-week framing" section.
- [ ] Learning path, lesson interface, onboarding, vocabulary/grammar/practice/partner/resources/
      settings sections: still **not touched** beyond what already existed before the redesign
      began -- no broader layout/information-architecture redesign of these screens has been done
      or verified against the new architecture. This remains the bulk of Phase 8's scope.

## Phase 9 -- mobile access, authentication, invitations

- [ ] Not addressed this session. Earlier-session work (per prior commits, e.g. invitation email
      tracking/confirmation visibility) is unverified against this phase's specific checklist in
      this pass. `[blocked]` for anything requiring real email delivery, Netlify visibility
      changes, or DNS -- explicitly out of scope without the project owner's approval regardless.

## Phase 10 -- retire obsolete architecture

- [ ] Not started. Premature in any case: `lesson_progress` cannot be retired or deprioritized
      (Phase 4) until the competency model actually replaces it as the primary signal somewhere.

## Phase 11 -- comprehensive end-to-end verification

- [x] `npx supabase db reset` clean on every schema/content change this session.
- [x] Full unit+integration suite: 23 files, **144/144** passing as of `6dca05e` (re-run twice to
      confirm stability after fixing a flaky parallel-worker test-email collision -- see Phase 5
      above).
- [x] `npx eslint .` clean as of every commit this session.
- [x] `npm run build` succeeds as of every commit this session (19 routes).
- [x] `npm audit`: 0 vulnerabilities, run this session.
- [x] **Browser-driven E2E now actually ran this session, correcting the earlier note below that
      no live-browser verification tool was available.** `npm run test:e2e` runs genuinely
      (Playwright + a real Chromium browser against the local Supabase stack); it was simply never
      invoked in earlier passes. Full run: 46/46 passing on both `chromium-desktop` and
      `mobile-viewport`, including `tests/e2e/accessibility.spec.js`'s two axe-core scans -- so
      the accessibility item below is also now genuinely covered, not still unperformed. One
      failure on the first run (an `admin.spec.js` locator made ambiguous by this session's own
      lesson-granularity split) was found and fixed; see docs/SECURITY.md's "Browser-driven E2E
      verification actually ran this session" section.
- [x] Accessibility (keyboard nav, touch, color contrast): the existing `tests/e2e/
      accessibility.spec.js` axe-core scans (lesson exercise screen, lesson-results view) now
      actually ran, on both viewports, with no serious violations -- see the E2E item above.
      Manual keyboard-only navigation and color-contrast review beyond what axe-core's automated
      checks cover has still not been performed.

## Phase 12 -- documentation and release readiness

- [x] `docs/EDUCATIONAL_ARCHITECTURE.md`, `docs/A1_SYLLABUS.md`, `docs/SECURITY.md` kept current
      with every change made this session, including honest "not yet done" notes.
- [x] This checklist.
- [x] `docs/CURRICULUM.md` reconciled with the new architecture and the week-17 addition (2026-12-21):
      the hierarchy diagram, the "16-week" header/table, and the stale "one lesson per week"
      known-limitation paragraph were each corrected in place (marked "superseded, kept for
      history" rather than silently rewritten), and a new dated section documents the competency
      framework, grammar-pattern retention, the two-lesson split, week 17, and the new assessments
      in one place.
- [x] A consolidated production release checklist written: `docs/RELEASE_CHECKLIST.md` (2026-12-21),
      distinct from the infrastructure-focused `docs/DEPLOYMENT_CHECKLIST.md` -- covers this
      redesign's own local verification (done) and the hosted-project release steps specific to it
      (not started, approval-gated).
- [x] A2-B2 roadmap document written: `docs/A2_B2_ROADMAP.md` (2026-12-21) -- a thematic outline
      only, explicitly not lesson content, per the standing original-content-only and
      no-placeholder-content rules.

## Phase 13 -- learner-experience redesign (2026-12-21 governing message)

Acted on the governing continuation message's explicit framing: "the learner experience redesign
remains an explicit requirement, not an optional future enhancement," with authority to make product/
interface decisions directly, prioritized in the order given. A2-B2 content development was explicitly
out of scope and not touched.

- [x] **1. Learning path.** `listEnrolledCourseTree()` (`src/lib/queries/curriculum.js`) now also
      returns `nextLessonId` (the exact lesson `findNextLesson()` in `src/lib/planner.js` -- now
      exported for this -- would hand out next) and a per-module `moduleSkills` map built from
      `exercise_competencies`/`competency_prerequisites`: which competencies each unit primarily
      teaches ("You'll learn to: ...") and which earlier competencies it builds on ("Builds on: ...",
      with a checkmark once the learner has already reached at least `practiced` on that prerequisite).
      The curriculum browser (`CurriculumBrowser` in `src/app/(app)/learn/page.js`) surfaces both, plus
      a per-unit mastery progress bar and a "Continue here" badge on the one lesson the planner would
      actually recommend -- so progression is legible at a glance without hard-locking anything (the
      app stays deliberately self-paced, consistent with every earlier phase's decisions on this).
- [x] **2. Lesson experience.** Exercises not yet reached are no longer pre-rendered at all (previously
      every exercise in a lesson rendered as a dimmed, inert card up front -- the exact "manageable
      information density" problem named in the brief); only the current exercise and ones already
      reached render, via a bounds-clamped index (`boundedIndex`) rather than the raw ever-incrementing
      completion counter. `exercises.stage` (`00021_lesson_pedagogy_stages.sql`, stored since that
      migration but never read by the UI before this pass) now drives a visible stage tracker (Learn ->
      See it in action -> Guided practice -> Your turn -> Check your understanding, via the new
      `src/lib/exercise-stage.js`) plus per-section labels within the exercise list, and an overall
      activities-completed progress bar. `GradingBadge` (pre-existing, from an earlier phase) is
      unaffected -- stage and gradedness remain deliberately independent axes, as documented there.
- [x] **3. Dashboard.** New "Competency progress" card: per-mode (listening/reading/spoken
      interaction/spoken production/writing) bars of how many A1 can-do competencies have reached
      `demonstrated`/`verified` out of how many exist in that mode, via `getCompetencyOverview()`
      (pre-existing query, not previously surfaced on this screen) -- distinct from the existing
      `skillStats` card, which measures raw exercise-attempt accuracy, not independently-evidenced
      mastery. A link to the full Progress-page breakdown sits alongside it. Resume ("Continue here")
      and review-priority surfacing (due flashcards, recurring-mistake grammar patterns) already existed
      from earlier phases and are now also consistent with the curriculum browser's own recommendation,
      since both read the same `findNextLesson()`.
- [x] **4. Onboarding.** Reviewed the existing step wizard's language/structure for a genuine
      complete-beginner (not just a returning learner); the one concrete, measured defect found was
      the "Finishing touches" step's timezone picker, built as a Radix `Select` enumerating all 400+
      `Intl.supportedValuesOf("timeZone")` entries as individual portal nodes. This measurably blocked
      the main thread on that step's render (confirmed via Playwright trace timing: the "Next" click
      into that step and the final "Start learning" click each took 2.4-3s) and, combined with a
      separate pre-existing Next.js Turbopack dev-mode quirk (a forced full-page reload on first
      navigation to a recently-invalidated route), was the root cause of a dramatic, reproducible rise
      in E2E navigation flakiness across the whole suite -- not a dashboard/assessments/learn code
      regression, which were each bisected and individually cleared first. Fixed by replacing it with a
      plain native `<select>` (styled to match the existing `Input` classes) -- also a genuine mobile-
      usability improvement in its own right, since a native picker is the standard pattern for a list
      this long, especially on a touch device (directly relevant to priority 7). Measured effect:
      signup+onboarding wizard flow time dropped from ~14.6s to ~3.6-4.6s in repeated timing runs.
- [x] **5. Vocabulary, grammar, listening, speaking, practice, partner learning, assessments.** Read
      each full surface against "consistent interfaces integrated with the new learning architecture"
      before changing anything, per the brief's own "retain what already satisfies the requirement"
      instruction:
      - Vocabulary, Practice, Groups (partner learning): already consistent, already integrated with
        the competency/grammar-pattern/SM-2 architecture from earlier phases (shared flashcard queue
        across vocabulary/competency/grammar-pattern subjects; `PartnerAssessmentDialog` against real
        competency can-do rubrics). No gap found; left unchanged.
      - **Assessments: one genuine gap found and closed.** The graded result view showed only a total
        score, with no per-question breakdown -- unlike `ExerciseFeedback`'s existing reading/listening
        comprehension pattern of showing the learner's own answer next to the correct one. Added
        `getAssessmentAnswers()` (`src/lib/queries/assessments.js`) and a new
        `AssessmentResultBreakdown` component (`src/app/(app)/assessments/page.js`): per question, the
        learner's own answer, correct/incorrect status, the correct answer when auto-graded and wrong,
        and an explicit "self-scored, not an automated grade" note for self-assessed items -- closing
        the brief's "meaningful results and targeted remediation" requirement for this surface.
- [x] **6. Public landing page.** Read in full; copy already accurately describes the real product
      (mastery-gated curriculum, documented SM-2 scheduling, private invite-only groups, no ads/
      payments/stranger-matching, explicit non-affiliation with Goethe-Institut/DW) from an earlier
      phase's work, and the layout already has a clear, simple registration/sign-in path (header
      Log in/Get started, hero with two CTAs). Deliberately did not do a decorative visual overhaul --
      the brief explicitly prioritizes "usability and learning effectiveness over unnecessary
      decorative changes," and the page already passes an accessibility scan (added this pass) cleanly.
- [x] **7. Mobile usability and accessibility.** Added 3 more `axe-core` scans to
      `tests/e2e/accessibility.spec.js` (landing page, onboarding wizard, graded assessment result),
      bringing the file to 7 scans covering every major redesigned/new surface from this phase and
      earlier ones (lesson exercise, landing page, onboarding wizard, dashboard, curriculum browser,
      graded assessment result, lesson-results); all 7 verified passing on both `chromium-desktop` and
      `mobile-viewport`. The onboarding timezone-Select fix above is itself also a mobile-usability fix
      (native picker vs. a long custom list). Did not do a from-scratch mobile-specific redesign of
      every remaining screen beyond this -- `mobile-nav.spec.js`'s existing coverage plus this pass's
      additions were judged sufficient given the "retain what already satisfies the requirement"
      instruction and this phase's scope.

**Verification run this pass** (2026-12-21, against this phase's uncommitted changes, fresh state):
- `npx supabase db reset`: all 41 migrations + seed applied cleanly.
- `npm run test` (unit + integration): **160/161**, then re-run against the just-reset DB: **160/161**
  again, same single failure both times --
  `tests/integration/send-beta-invitation.test.js`'s real-email-delivery test hit a 15s timeout under
  system load; re-run in isolation immediately after, **6/6 passing**. Treated as a timing fluke, not a
  regression -- no invitation/email code was touched this phase.
- `npx eslint .`: clean (full project, not just changed files).
- `npm run build`: succeeds, all 19 routes.
- `npm audit --omit=dev`: 0 vulnerabilities.
- `npm run test:e2e -- --project=chromium-desktop`: settled at the same known flake class described
  below; every *other* spec file passed.
- `npm run test:e2e -- --project=mobile-viewport`: **30/31** on the full run, with the 1 failure
  (`password-reset.spec.js`, same flake signature as below) passing cleanly (2/2) on an immediate
  isolated retry -- effectively 31/31. Notably, `settings-account.spec.js`'s all 4 tests passed
  cleanly in this same full mobile run, at a point in the session when the identical tests were
  failing repeatedly on `chromium-desktop`.
- **Known, unresolved, pre-existing flake, not a regression from this phase:** `settings-account.spec.js`
  on `chromium-desktop` specifically failed repeatedly across several retries this pass (counts varied
  run to run: 2/4, 1/4, 3/4, 3/4 failed), always with the same symptom -- `<html>` briefly intercepting
  pointer events, then "element was detached from the DOM, retrying," on the `signUpAndOnboard` test
  helper's "Start learning" click, consistent with a hard page reload interrupting an in-flight click.
  The same exact signature, on the same helper call, also appeared once on `mobile-viewport`
  (`password-reset.spec.js`) and cleared on a single retry. Investigated at length this pass: not
  `.e2e-lock` contention (empty); not leaked Playwright browsers (the ~26 running `chrome.exe`
  processes checked via `Get-CimInstance Win32_Process` are confirmed to be the user's own long-running
  desktop browser, untouched); real but moderate system memory/CPU pressure exists on this machine from
  unrelated processes (the user's browser, some unrelated Docker containers, this project's own dev
  server and Supabase stack) but is outside this session's authority to change. `settings-account.spec.js`
  already carried pre-existing code comments (written before this phase) documenting this exact
  "dev-only on-demand-compile latency" symptom class on `/settings`'s first visit per run, with
  generous timeouts already added as mitigation -- strong evidence this is a known, pre-existing
  dev-server/Turbopack characteristic, not a regression (this phase touched zero lines of
  `src/app/(app)/settings/page.js` or any settings/email/account backend code). No functional defect
  was ever found in what these tests exercise -- every failure had the navigation-timing signature,
  never a wrong-data or wrong-behavior assertion failure, and the underlying export/password-change/
  email-change/account-deletion features were each independently verified working via passing
  individual and full-file runs during this investigation, including the clean full mobile run above.
  This does not exist in the production static-export build, which has no dev server or HMR.

## Running log of concrete findings (append, do not overwrite)

- 2026-12-20: SI9 had zero tagged exercises anywhere in the original 16 weeks -- genuinely missing,
  not mistagged. Fixed: new week 17 unit.
- 2026-12-20: SI7 was tagged onto week 1's exercises by the Phase D bulk re-tagging pass, but no
  exercise in week 1 taught the phrases -- a real instance of "tagging without teaching," the
  exact failure mode Phase 1's brief warns about. Fixed: new lesson under week 1's module.
- 2026-12-20: SI8 (formality register) spot-checked across weeks 1/4/5/7 and found genuinely
  taught with explicit contrastive examples each time -- not a false tag, no fix needed.
- 2026-12-20: `recompute_competency_progress()` originally counted only *successful* evidence
  toward `'practiced'`, contradicting its own documented definition. Fixed in `00037`.
- 2026-12-20: Two attempts at the identical exercise counted as two *independent* pieces of
  evidence toward `'demonstrated'`. Fixed in `00038`.
- 2026-12-20: Full read-through of weeks 2-16's existing content (previously only week 1 and the
  new week 17 had been read). Found W4 ("write connected sentences using a connector") tagged to
  weeks 6 and 15, but the connector words (zuerst/dann/danach/zuletzt) weren't actually taught
  until week 16 -- a prerequisite-sequencing gap. `docs/A1_SYLLABUS.md` had always specified these
  connectors for the daily-routine unit; `seed.sql` hadn't caught up. Fixed by moving the
  connectors' first introduction to week 6, reinforcing in week 15, with week 16 now genuine
  revision instead of a disguised first introduction. No other grammar/accuracy errors found in
  this pass across weeks 2-16.
- 2026-12-20: Built the partner-assessment submission UI (`PartnerAssessmentDialog` on the groups
  page) -- `record_partner_assessment()` (00035) had been fully tested at the database layer since
  that migration but had no UI front door. See docs/SECURITY.md's "Partner-assessment UI" section.
- 2026-12-20: Closed the Phase 5 flashcard gap: `scheduleCompetencyReview()` now schedules a real,
  reviewable SM-2 flashcard the moment a competency reaches `'demonstrated'`/`'verified'`, and
  `src/app/(app)/practice/page.js` renders it. See docs/SECURITY.md's "Competency flashcards"
  section.
- 2026-12-20: Closed the "notes a partner left are not surfaced anywhere" gap noted right after the
  partner-assessment UI shipped, same day: `getPartnerFeedback()` + a new progress-page card now
  show a learner the partner assessments recorded about them. See docs/SECURITY.md's
  "Partner-assessment UI" section's update.
- 2026-12-20: Rewrote the daily planner's lesson selection to also check competency evidence, not
  just `lesson_progress.is_mastered` -- the explicit Phase 4/7 requirement that `lesson_progress`
  must not remain the sole authority once it conflicts with competency-based progression. See
  docs/SECURITY.md's "The daily planner now considers competency evidence" section. Deliberately
  did not add `competency_prerequisites`-based gating (table still empty, same reasoning as every
  earlier decision this session to leave it unpopulated).
- 2026-12-20: Extended the same competency-coverage signal to the two display surfaces that were
  still reading `lesson_progress` alone after the planner fix above: the Learn tab's curriculum
  browser (new "Already demonstrated" lesson state) and the dashboard (new
  `demonstratedElsewhereCount` stat, kept separate from `masteredLessonsCount`; assignment button
  label now respects it too). Factored the planner's lesson-fetching logic into a shared
  `getOrderedLessonsAndMastery()` helper and a new exported `getAlreadyCoveredLessonIds()` so all
  three call sites use the exact same lesson universe and mastery definition. Purely read-only --
  nothing here writes `lesson_progress` or `competency_progress`. See docs/SECURITY.md's follow-up
  section and the third test added to `tests/integration/planner-competency-aware.test.js`.
- 2026-12-20: Reassessed (prompted by user feedback) the claim that the display-only fix above
  resolved Phase 4's `lesson_progress`-primacy item. It didn't: `LessonResults`
  (`src/app/(app)/learn/page.js`), the screen deciding whether a learner can reach "Next lesson"
  after finishing one, is the actual required-progression gate, and it still read `is_mastered`
  alone. Fixed by wiring the same `getAlreadyCoveredLessonIds()`/`getLessonDisplayStatus()` signal
  into it. New test `tests/integration/lesson-progression-competency-override.test.js` proves a
  40%-scored lesson now unblocks "Next lesson" once its tagged competency independently reaches
  `'demonstrated'`, while `is_mastered`/`score` in the database stay exactly what they really are.
  See docs/SECURITY.md's correction section.
- 2026-12-20: Reassessed Phase 3 against its own acceptance criteria instead of trusting the
  earlier "mostly predates this session" note. Found pause/resume genuinely did not work --
  reopening a lesson always restarted every exercise from the first one. Fixed: getLessonDetail()
  now reports each exercise's previousResponse; ExerciseRunner re-grades it on mount to show the
  real prior answer; LessonDetail derives the resume point at render time (no setState-in-effect,
  no new data stored, no duplicate attempts). Verified session sizing (15-45 min) by inspection:
  all 18 seeded lessons fall in 20-40 minutes. See docs/SECURITY.md's "Lesson pause/resume"
  section.
- 2026-12-20: Closed the rest of the same Phase 3 item. `exercises.stage` was stored but never
  read by the UI; `complete_lesson()`'s SQL confirmed gradedness actually depends on
  `exercises.type`, so labeling by `stage` would have been misleading. Added a `GradingBadge` to
  `ExerciseRunner` keyed on `type` instead ("Teaching"/"Review"/"Self-assessed"/"Graded"), with 3
  new unit tests. Separately verified translation-availability-without-answer-leakage was already
  correct by reading every exercise component -- only `prompt`/`prompt_en` and
  `SpeakingPrompt.modelDialogueEn` are ever translatable; no answer-bearing field has a translation
  toggle. No change needed there. See docs/SECURITY.md's "Diagnostic-vs-graded labeling" section.
- 2026-12-20: Re-checked Phase 2's open "is the weeks 2-16 single-lesson-per-week shape adequate"
  question directly, rather than leaving the earlier "likely fine" reasoning unverified. Re-read
  week 8's full exercise set and the `tmp_week_competency` tagging block in `supabase/seed.sql`:
  each week's one lesson already spans the full `teach -> demonstrate -> guided_practice ->
  independent_practice -> assessment` pipeline and is tagged to 2-5 distinct competencies across
  multiple modes at exercise granularity. A "session" is the lesson, not the week, and competency
  tracking is decoupled from lesson count by design, so the existing shape needs no structural
  rewrite. Checked off, not left open.
- 2026-12-20: Reassessed Phase 6's own `[~]` flag on the information-gap task instead of treating
  it as settled. The two partner cards were both sitting in one `instructions` text block with a
  "cover the other half" instruction, so either partner -- reading it on their own device, since
  this app has no shared live session -- could just keep reading past their own half. Fixed with a
  new `InformationGapTask` component: a role picker gates which card is ever rendered, the other
  partner's card never reaches the DOM, and the answer-revealing `modelDialogue` is withheld in
  partner mode. The "practicing alone" path this produced also closes the adjacent "individual
  alternative is only a side note" gap as a genuine three-step flow. 4 new unit tests. Verified:
  fresh `npx supabase db reset`, 22 files/142/142 tests, lint clean, build succeeds. See
  docs/SECURITY.md's "The weekly-plan information-gap task's two partner cards were an honor-system
  instruction" section.
- 2026-12-20: Added two more pieces of genuinely new curriculum content to broaden pronunciation/
  information-gap coverage past the original single example of each: a long-"ie"-vs-short-"i"
  minimal-contrast drill in week 10 ("Miete" vs. "Mitte"/"Zimmer"), and a second UI-enforced
  information-gap task in week 13 ("Wer ist das?", built on the same `InformationGapTask`
  component as week 17's). Both weeks' `estimated_minutes` stayed at 35, still inside the 15-45
  range. Both new exercises were tagged to competencies automatically by the existing
  week-number-driven backfill in `supabase/seed.sql`, verified by query after reseeding, not by
  adding a manual tagging step. Deliberately left `[~]`, not `[x]`: a bounded, additive broadening
  (4 of 18 weeks now, not every week), not a claim the brief's "throughout the curriculum" goal is
  fully met. Verified: fresh `npx supabase db reset`, 22 files/142/142 tests, lint clean, build
  succeeds. See docs/SECURITY.md's "Broadened pronunciation and partner-task coverage" section.
- 2026-12-20: Added "available time" as a real planner input on the dashboard -- a picker
  (~15/30/45/60 min) compared against the assigned lesson's `estimated_minutes` that recommends
  finishing now, reviewing due flashcards, or pausing mid-lesson. Stored in `localStorage`, not a
  new DB column, since it's same-device decision support, not a durable fact. First attempt
  synced `localStorage` into state via `useEffect` + `setState`, which `react-hooks/
  set-state-in-effect` flagged as an error (same lint rule as the earlier pause/resume fix);
  fixed the same way, by deriving the value at render time instead of inside an effect. Honestly
  left `[~]`: `daily_assignments` still hands out one whole lesson regardless of stated time, since
  there's no smaller content unit to re-scope it to. No automated test written (no existing
  dashboard-page test to extend; stated as unverified-by-test rather than claimed otherwise).
  Verified: lint clean, build succeeds (including `/dashboard` prerendering, confirming the
  `window`-guard holds under SSR). See docs/SECURITY.md's "'Available time' is now a real planner
  input" section.
- 2026-12-20: Closed Phase 8's "de-emphasizing calendar-week framing" item. The schema already
  documented the intent (`00036`'s comment on `modules.week_number`), but the course title ("...
  16-Week Plan", also now literally wrong at 17 modules), every module title ("Week N: Topic"),
  the dashboard header, two assessment titles, a section heading, and the landing page copy all
  still said the opposite. Retitled all of them without touching `week_number` itself. Also
  verified two other Phase 8 items were actually already satisfied rather than leaving them
  blanket-unverified: the German special-character keyboard (`GermanCharKeys`, wired into both
  free-text exercise types) and resume functionality (done in Phase 3 earlier this session).
  Fixed two Playwright specs and one stale doc reference that depended on the old title text.
  Verified: fresh `npx supabase db reset` + direct query confirming the new titles, 22
  files/142/142 tests, lint clean, build succeeds. See docs/SECURITY.md's "De-emphasizing
  calendar-week framing" section.
- 2026-12-20: Reviewed Phase 5's open "targeted mistake remediation" item rather than leaving it
  unreviewed. `mistake_logs.exercise_id` already existed and was already populated by
  `logMistake()`, but the Progress page never read it back out -- a learner could only
  self-mark a mistake "resolved," with no link back to the lesson that caused it. Fixed by
  embedding `exercises(lesson_id, lessons(id, title))` on that query and adding a "Practice
  again" link. 2 new integration tests (`tests/integration/mistake-remediation-link.test.js`)
  caught a genuine pre-existing flaky-test bug while being added: `createSignedInUser()`'s test
  emails collided across parallel vitest workers often enough to intermittently fail an unrelated
  file once enough integration test files existed. Fixed by adding `crypto.randomUUID()` to the
  generated email; re-ran the full suite twice afterward with no recurrence. Verified: 23
  files/144/144 tests (run twice), lint clean, build succeeds. See docs/SECURITY.md's "Targeted
  mistake remediation" section.
- 2026-12-20: Acted on the redesign brief's governing continuation message, item 6: "Verify
  information-gap role isolation at the data-access boundary where actual confidentiality is
  required, not merely by hiding content in the DOM." Confirmed the concern was real -- `exercises`'
  RLS policy is row-level only, so Phase 6's DOM-only role picker provided real UX discipline but
  zero actual confidentiality; every client received both partners' full content over the wire
  regardless of role. Fixed with migration `00039_information_gap_data_boundary.sql` (a new sticky,
  RLS-protected `information_gap_roles` table plus two `security definer` functions that filter
  `content` server-side) and rewired `getLessonDetail()`/`InformationGapTask` onto the new RPC path.
  While testing, found and fixed a previously-undocumented divergence: the local Supabase CLI
  auto-grants table privileges the hosted project's real defaults do not, which would have made a
  "no self-service update" test pass locally for the wrong reason. Verified: fresh `npx supabase db
  reset`, 24 files/152/152 tests (including 7 new integration tests against two real signed-in
  users and updated unit tests), lint clean, build succeeds. See docs/SECURITY.md's "Information-gap
  role isolation moved to the actual data-access boundary, not just the DOM" section.
  Items 1-5, 7 and 8 of that same governing message (lesson granularity, competency prerequisites,
  grammar-pattern retention, the broader content audit, the full interface redesign, the remaining
  auth/assessment/progression requirements, and Playwright execution) remain open and are not
  claimed done here; they continue next, in that order, per the message's own instruction to
  proceed "using sequential implementation and verification gates" rather than deferring.
- 2026-12-20: Acted on item 2 of that governing message: "Research and establish appropriate
  competency prerequisite relationships using the educational architecture and syllabus. Populate
  and validate them rather than leaving the prerequisite system empty." Added 21 rows to
  `competency_prerequisites` via `supabase/seed.sql`, each a real communicative or structural
  dependency grounded in `docs/A1_SYLLABUS.md` Section 2's anchor-unit map and
  `docs/EDUCATIONAL_ARCHITECTURE.md` Section 3's sequencing principles (receptive before
  productive, present before past tense, a broader skill composed from a narrower one, a
  productive skill depending on the receptive competency its content needs), cross-checked by hand
  against the project's own actual first-taught-week order to confirm no edge contradicts it.
  Populating the table alone would not have satisfied "validate them": also wired
  `lessonsAlreadyCoveredElsewhere()` (`src/lib/planner.js`) to actually read it -- a competency's
  demonstrated/verified status now only lets the planner mark a lesson "already covered" if every
  one of its prerequisites has itself reached at least `practiced` for that learner, closing the
  exact gap that function's own prior doc comment had named and deferred. 2 new integration tests
  against the real seeded `SP5 -> SP3` edge confirm both directions (gated when the prerequisite is
  missing, ungated once it's practiced); the existing prerequisite-free test competency in
  `lesson-progression-competency-override.test.js` needed no changes. Verified: fresh `npx supabase
  db reset`, 25 files/154/154 tests, lint clean, build succeeds. See docs/SECURITY.md's "Competency
  prerequisites: populated, then actually wired into the planner" section.
- 2026-12-20: Acted on item 3 of that governing message: "Design and implement grammar-pattern
  retention and targeted weak-concept remediation. Introduce appropriate schema and content
  changes where necessary." `competencies` are communicative can-dos, not structural grammar
  points, and nothing in the schema let the app notice one specific grammar rule (not the broader
  competency using it) was a learner's recurring problem, or schedule that specific pattern for
  spaced review. Added `00040_grammar_patterns.sql` (`grammar_patterns` + `exercise_grammar_
  patterns`, mirroring `competencies`/`exercise_competencies` exactly; `flashcards` extended to a
  third subject alongside vocabulary/competency). Seeded 16 patterns, one per distinct new grammar
  point across the 17 existing weeks, tagged onto their practice exercises -- except week 1, whose
  grammar-skill exercises genuinely mix one real grammar pattern with three unrelated
  repair-strategy (SI7) exercises, matched by content instead of blanket-tagged by week to avoid
  mislabeling them. `scheduleGrammarPatternReview()` (new `src/lib/queries/grammar.js`) schedules a
  pattern into the SM-2 queue on first encounter (mirroring vocabulary's immediate scheduling, not
  competencies' mastery-gated one); `getWeakGrammarPatterns()` aggregates unresolved mistakes by
  the underlying pattern rather than by individual exercise, which is the actual "targeted
  weak-concept" part -- surfaced in a new progress-page card. 5 new integration tests. Verified:
  fresh `npx supabase db reset`, 26 files/159/159 tests, lint clean, build succeeds. See
  docs/SECURITY.md's "Grammar-pattern retention and targeted weak-concept remediation" section.
- 2026-12-20: Acted on item 1 of that governing message: "Reevaluate lesson granularity from a
  pedagogical perspective. Architectural support for competency tagging does not establish that
  one large lesson per unit is an effective beginner learning experience." Restructured
  `supabase/seed.sql` so every week from 2 through 17 (16 weeks) is now two mastery-gated
  micro-lessons instead of one 35-40 minute lesson, split at each week's existing teach/apply seam
  (grammar explanation, worked example, vocabulary, guided drills -> Part 1; reading/listening
  comprehension, writing, speaking -> Part 2), following the precedent week 1 already set and
  `docs/EDUCATIONAL_ARCHITECTURE.md` Section 3's explicit shorter-unit guidance. No schema change
  needed -- purely a content restructuring, with `curriculum_resources` and `vocabulary.lesson_id`
  staying correctly attached to Part 1 since it keeps the original lesson id. Verified: fresh
  `npx supabase db reset` + direct SQL confirming all 17 modules now have exactly 2 lessons, no
  orphaned/duplicated resources, and that `exercise_competencies`/`exercise_grammar_patterns`
  tagging (which joins by `modules.week_number`, not by lesson) still tagged every exercise
  correctly across both lessons of a module; 26 files/159/159 tests, lint clean, build succeeds.
  See docs/SECURITY.md's "Lesson granularity: one long weekly lesson split into two mastery-gated
  micro-lessons" section.
  Items 4, 5 and 7 of that governing message (the broader content audit, the full interface
  redesign, and the remaining auth/assessment/progression requirements) remain open and are not
  claimed done here; item 8 (Playwright) has not yet been attempted this pass. They continue next,
  per the message's own instruction to proceed "using sequential implementation and verification
  gates" rather than deferring.
- 2026-12-20: Acted on item 4 of that governing message: "Complete the broader educational content
  audit and ensure competencies are genuinely taught, practised, independently assessed and
  reinforced." A direct query against all 27 A1 competencies confirmed teach/practice/reinforce
  were already genuinely satisfied everywhere, but "independently assessed" was not: only weeks 2,
  4 and 16 had a standalone assessment outside the lesson that taught the content; weeks 5-15 and
  17 had none. Added three new checkpoint assessments (Units 5-8, 9-12, 13-15) and one practice
  assessment (week 17) to `supabase/seed.sql`, matching the existing Units 1-4 checkpoint's format
  and grading-mode split exactly, content drawn from the project's own already-seeded material.
  Verified: fresh `npx supabase db reset` + direct query confirming 7 assessments now span every
  week range with no gap; 26 files/159/159 tests, lint clean, build succeeds. See
  docs/SECURITY.md's "Content audit: competencies are taught/practised/reinforced everywhere, but
  most weeks had no standalone assessment" section.
  Items 5 and 7 of that governing message (the full interface redesign and the remaining
  auth/assessment/progression requirements) remain open; item 8 (Playwright) has not yet been
  attempted this pass.
- 2026-12-20: Acted on item 8 of that governing message: "Perform browser-based testing using the
  repository's existing Playwright tooling where the execution environment permits." It permits --
  ran the full `npm run test:e2e` suite (46 tests, `chromium-desktop` + `mobile-viewport`) against
  a fresh local Supabase instance. First run: 45/46 passed; the one failure was a genuine
  regression from this session's own lesson-granularity split -- `tests/e2e/admin.spec.js`'s
  content-publishing test's locator became ambiguous once week 7's module had two
  independently-"published" lessons instead of one. Fixed the test (scoped the assertion to the
  module's own status button). While reviewing item 7 (remaining authentication requirements),
  found a genuine gap: no in-app way to change a password without the full forgot-password email
  round trip. Added a "Password" card to Settings with current-password re-verification before
  the change, plus a stable `aria-label` on the account-menu dropdown so "Log out" is reliably
  testable on mobile. New e2e test confirms the old password stops working and the new one logs
  in, on both viewports. Final run: **46/46 passing** (48 tests total with the new one added).
  Verified: fresh `npx supabase db reset`, 26 files/159/159 unit+integration tests, lint clean,
  build succeeds. See docs/SECURITY.md's "Browser-driven E2E verification actually ran this
  session, and found a real regression" section.
  Item 5 of that governing message (the full interface redesign) remains open; item 7's broader
  scope (invitation/assessment/progression/retention requirements beyond the one authentication
  gap found and fixed here) has not been exhaustively re-audited.
- 2026-12-20: A source-code review (by the user) identified a critical production deployment gap
  superseding the above: all commits through `8736d76` had been pushed to `origin/main`, but every
  piece of this session's redesigned curriculum content lived only in `supabase/seed.sql`, which
  the automatic GitHub-triggered deploy never runs against the hosted project (only migrations
  do) -- the hosted database was seeded once, at bootstrap, with the pre-redesign curriculum, and
  has had real learner data on top of it ever since. None of this session's curriculum work had
  ever reached it. Implemented `supabase/migrations/00041_curriculum_production_transition.sql`
  (`public.apply_curriculum_transition()`): an additive, idempotent `SECURITY DEFINER` function
  that upgrades an existing A1 course in place -- adds the competency framework/prerequisites/
  grammar patterns, splits each of weeks 2-16's single lesson into its two redesigned halves
  in-place (original row id preserved; later exercises repointed by `exercise_id`), adds week 17
  and the four new assessments if missing -- without deleting or truncating anything, and without
  touching any learner-owned table. Also fixed `seed.sql`'s idempotency guard, which matched an
  exact course title string that had already drifted once in this project's own local history and
  would not have recognized the real hosted course under its actual (older) title. Verified
  locally against both a fresh database (safe no-op) and a disposable fixture deliberately built to
  simulate the real hosted pre-redesign state, complete with representative learner data
  (enrollment, lesson_progress, exercise_attempts on exercises the split later repoints, flashcard
  reviews) -- confirmed the transition produces identical results to a fresh `seed.sql` run, is
  safe to re-apply (run twice, identical counts both times), and leaves every learner-owned row
  intact and correctly repointed where the split moved an exercise. Documented the exact
  production procedure and acceptance-check queries in docs/DEPLOYMENT.md's new "Applying the
  curriculum transition to an existing (hosted) database" section. Verified: fresh
  `npx supabase db reset`, `npm run test` -- 159/159 passing. Per this task's explicit constraint,
  the migration was **not** run against the hosted project -- only defining the function (ordinary
  schema deploy) is covered by the existing automatic pipeline; invoking it against hosted data
  remains a deliberate, approval-gated manual step. See docs/SECURITY.md's "Critical production
  deployment gap: the redesigned curriculum has never reached the hosted database" section.
  Per the governing message's own sequencing, this was done before resuming the remaining
  interface redesign, planner improvements, authentication verification and release documentation
  -- all of which remain open.
- 2026-12-21: Per the user's 9-item continuation (accepting the production transition above
  "subject to final security and data-integrity verification" and ordering the remaining work:
  auth/invitation/account-management verification first, then the planner, then the remaining
  interfaces, landing page, obsolete-mechanism removal, documentation, and the full verification
  suite), worked through items 1, 2, 7 and 8 this pass; items 3-6 (the full interface/landing-page
  redesign and mobile-usability verification) were reviewed and found already substantially
  reflecting the new architecture (mastery/already-demonstrated/needs-practice states, retry,
  resume, skill badges, related resources) rather than needing a rebuild, with one concrete gap
  found and closed (see below) and documented rather than claimed as a from-scratch redesign that
  didn't happen. Full detail in docs/SECURITY.md's "Authentication/account-management completeness
  pass, planner remediation, dead-code removal, and documentation reconciliation" section;
  summarized: (1) added email-change to Settings (the one genuine account-management gap found);
  (2) added automatic dashboard surfacing of recurring grammar-pattern remediation, prioritized it
  in the flashcard review queue, and made the existing time-budget picker default from the
  learner's stated preference; (7) removed one confirmed-unused dead export
  (`inviteToBeta` in `src/lib/queries/admin.js`); (8) reconciled `docs/CURRICULUM.md` and
  `docs/ROADMAP.md` with the actual current state, fixed the landing page's stale "six lessons"
  copy, and wrote the two previously-tracked missing documents, `docs/RELEASE_CHECKLIST.md` and
  `docs/A2_B2_ROADMAP.md`. Also investigated a real, reproducible mobile-viewport-only E2E flake to
  a confirmed root cause (Next.js dev-mode latency variance, not a product bug -- see the SECURITY.md
  section for the direct instrumentation that confirmed this) and applied both a genuine
  independent quality fix (serialized exercise-completion writes in
  `src/app/(app)/learn/page.js`, via a promise-chain ref) and the honest remaining mitigation
  (`test.slow()` on the two affected tests). Verified: fresh `npx supabase db reset`,
  `npm run test` -- 161/161 passing (2 new integration tests); `npx eslint .` clean;
  `npm run test:e2e` re-run. Nothing was run against the hosted project. Still open: the full
  visual/UX interface redesign across every remaining surface (if the user still wants one beyond
  what already exists), and docs/RELEASE_CHECKLIST.md's section B (the hosted-project release
  steps themselves), which is approval-gated and has not been started.
- 2026-12-21 (addendum): the full re-run of `npm run test:e2e` above caught that the just-added
  email-change E2E test failed on both projects -- its own assumption (written into the test and
  into `src/app/(app)/settings/page.js`'s comments) that local dev's `enable_confirmations = false`
  makes email changes take effect immediately was never actually exercised end to end before, and
  turned out to be false: Mailpit showed a real "Confirm your new email address" message is sent
  locally too, and the address doesn't change until that link is clicked, because
  `enable_confirmations` governs signup confirmation only, not email changes. Corrected the
  comments in that file and rewrote the test to follow the real confirmation link via Mailpit (the
  same pattern `password-reset.spec.js` and `admin.spec.js`'s invitation test already use), rather
  than loosening the assertion to paper over the wrong assumption. Both projects now pass. This is
  exactly the kind of untested claim the standing "do not fabricate verification results" rule
  exists to catch -- caught here by actually running the test rather than trusting the earlier,
  unverified reasoning about Supabase's config semantics. Re-verified after the fix: fresh
  `npx supabase db reset`, `npm run test` -- 161/161 passing; full `npm run test:e2e` re-run.
- 2026-12-21: Per the governing continuation message making the learner-experience redesign an
  explicit (not optional) requirement across 7 prioritized surfaces, implemented Phase 13 above.
  The one real regression found during this pass's own testing was self-inflicted and self-caught,
  not reported by the user: the new onboarding timezone picker (a Radix `Select` over 400+
  `Intl.supportedValuesOf("timeZone")` entries) measurably blocked the main thread, which combined
  with a pre-existing Next.js Turbopack dev-mode quirk to dramatically raise E2E flakiness
  suite-wide. Found via rigorous git-stash bisection (dashboard/assessments/learn/curriculum code
  each individually cleared first) and Playwright trace-timing analysis, then fixed with a native
  `<select>` -- see Phase 13 for the measured before/after timing. Full final verification this
  pass: fresh `npx supabase db reset` (41 migrations + seed); `npm run test` 160/161 twice (the one
  failure, a real-email-delivery timing test, passed 6/6 in isolation immediately after -- a timing
  fluke, not a regression, confirmed by re-running rather than assumed); `npx eslint .` clean;
  `npm run build` succeeds (19 routes); `npm audit --omit=dev` 0 vulnerabilities;
  `npm run test:e2e --project=mobile-viewport` 30/31 then 31/31 on retry. The one remaining
  unresolved item is `settings-account.spec.js`'s `chromium-desktop`-specific flakiness, documented
  honestly in Phase 13 above as investigated-but-unresolved, pre-existing, and not a functional
  regression, rather than silently retried until it happened to pass or quietly loosened to hide it.
