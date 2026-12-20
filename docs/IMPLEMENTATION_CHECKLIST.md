# Implementation checklist: education-first redesign

Persistent, living source of truth for the comprehensive redesign. Update this file every time a
phase advances, a gap is found, or a limitation is accepted -- not just at the end. Do not restart
work this file marks done; re-verify it instead if something seems off.

Status markers: `[x]` done and verified, `[~]` partially done (see note), `[ ]` not started,
`[blocked]` needs something outside this session's authority (hosted DB, DNS, real email, etc.).

Last updated: 2026-12-20, mid-session, after commits through `85d6b4c`.

## Baseline (section 3 of the brief)

- [x] Git status clean; local `main` is 2 commits ahead of `origin/main` (`83360d4`, `85d6b4c`,
      not pushed -- per the no-push constraint). Full local history: `git log --oneline`.
- [x] `AGENTS.md`, `docs/EDUCATIONAL_ARCHITECTURE.md`, `docs/A1_SYLLABUS.md` read this session.
- [x] This checklist created (`docs/IMPLEMENTATION_CHECKLIST.md`).

## Phase 1 -- comprehensive curriculum audit

- [x] Competency count reconciled: 27 (not 28 or 25) -- `EDUCATIONAL_ARCHITECTURE.md` Section 2a,
      verified against CEFR Companion Volume descriptor scales via live lookup, not memory.
- [~] **Per-competency coverage audit.** Done in full only for week 1 (both lessons) and the new
      week 17. Found and fixed: SI9 had zero content anywhere (now has a full lesson); SI7 was
      tagged onto week 1 but never actually taught (now has a full lesson). Spot-checked SI8
      (formality register) across weeks 1/4/5/7 -- genuinely taught, not a false tag. **Weeks
      2-3, 5-16 have not yet been read exercise-by-exercise for the full checklist this phase
      requires** (explicit teaching, examples, prerequisites, guided practice, independent
      application, assessment evidence, delayed reinforcement, A1-appropriate difficulty,
      comprehensible instructions). This is the single largest remaining piece of Phase 1.
- [ ] **Linguistic accuracy audit** (articles, plurals, conjugation, word order, natural
      expression, translation accuracy, register, ambiguous questions, wrong answer keys) across
      all ~175 exercises and ~190 vocabulary rows. Not systematically done; only incidentally
      checked for the two new lessons (self-authored, so presumed correct, not independently
      re-checked by a second pass).
- [ ] Duplicate/low-value exercise identification across weeks 2-16.
- [ ] Gap matrix document (competency x week x evidence-type coverage table). Not yet written as
      a standalone artifact; `EDUCATIONAL_ARCHITECTURE.md` Section 2a and this file are the
      closest approximations so far.

**Next action for Phase 1**: read weeks 2-16 systematically (seed.sql content + any exercises
added since), building the gap matrix as it goes, fixing concrete errors found rather than just
cataloguing them.

## Phase 2 -- final curriculum architecture and content transition

- [x] Schema supports competency-based sessions without a new migration (`lessons` already
      many-per-`module`; `exercise_competencies` already links exercises to competencies).
- [x] Two new genuinely-new-content micro-sessions authored: SI7 repair strategies (week 1,
      lesson 2, 9 exercises) and the SI9 "Free time, hobbies and preferences" unit (week 17,
      12 exercises, including a real two-role information-gap task and two pronunciation drills).
- [ ] Weeks 2-16 have **not** been rewritten or re-sequenced into the new session model; they
      remain in their original lesson-per-week shape, just retagged (Phase D of the architecture
      doc). Whether each of those weeks' existing shape is *adequate* as a competency-based
      session, or needs splitting/rewriting, is exactly what Phase 1's remaining audit must
      determine before this phase can honestly be called done.
- [ ] Broader pronunciation/information-gap/partner-task coverage beyond the two examples built
      so far ("broaden...throughout the curriculum rather than confining them to isolated
      demonstrations" -- explicit brief requirement, not yet met).
- [ ] Curriculum versioning (`courses.version`/`superseded_by`, schema done in `00036`) has never
      actually been exercised -- no second course version has been created.

## Phase 3 -- complete learning methodology

- [x] Teach -> demonstrate -> guided_practice -> independent_practice -> assessment stage
      taxonomy already exists (`00021`) and is used by all exercises, including the new ones.
- [x] English explanations by default; German vocabulary/expressions taught before being
      required in instructions (existing pattern, followed in new content).
- [ ] No dedicated verification pass has been run specifically against this phase's checklist
      (diagnostic-vs-graded labeling, translation availability without answer leakage, 15-45
      minute session sizing, pause/resume). The underlying mechanisms mostly predate this
      session; they have not been re-verified against this specific phase's acceptance criteria.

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
- [ ] **`lesson_progress`/`complete_lesson()` is still the primary signal the rest of the app
      reads** (dashboard, learn-page lesson list, mastery badges). Competency progress is only a
      secondary, additive display on the progress page. The brief's explicit requirement --
      "the existing `lesson_progress` model must no longer act as the primary educational
      authority wherever it conflicts with competency-based progression" -- is **not met yet**.
      This is the largest remaining piece of Phase 4 and arguably of the whole redesign: it
      requires deciding, page by page, what currently reads `lesson_progress` and whether it
      should read competency coverage instead, then changing it without breaking existing learner
      history.
- [ ] No second curriculum version exists yet, so "mixing evidence from incompatible curriculum
      versions" has no real scenario to test against.

## Phase 5 -- vocabulary, grammar and retention systems

- [x] `flashcards`/`flashcard_reviews` SM-2 scheduler extended to accept a `competency_id` instead
      of only a `vocabulary_id` (`00036`), with a CHECK constraint requiring exactly one.
- [ ] **Nothing yet generates or surfaces a competency/grammar flashcard in the actual
      practice/review UI.** The schema accepts them; no code path creates one. This is a real,
      not-yet-closed gap, not a documentation nicety.
- [ ] Grammar-pattern and fixed-expression review items: not designed or implemented.
- [ ] Targeted mistake remediation beyond what predates this session: not reviewed this session.

## Phase 6 -- listening, speaking, writing, partner learning

- [x] Browser TTS listening practice (`SpeakButton`, pre-existing) reused, including for the two
      new pronunciation drills this session added.
- [x] Two pronunciation-discrimination exercises exist (ich-/ach-Laut; schon/schön), reusing
      `listening_comprehension`'s existing TTS wiring rather than a new exercise type.
- [~] **One genuine two-role information-gap task exists** ("Der Wochenplan", week 17). Partner
      roles are honor-system (both halves are in one `instructions` text block with explicit
      "cover the other one" framing), not UI-enforced per-role delivery -- there is no
      role-aware UI, no "Role A/Role B" screen split, no role-switching mechanic, and no
      **partner-assessment submission interface** at all, even though the `record_partner_assessment`
      RPC and its authorization rules are fully built and tested at the database layer. This is a
      concrete, scoped front-end gap, not a vague one: build a screen where a logged-in partner in
      a shared `practice_session` can see the rubric and call that RPC.
- [ ] Individual (no-partner) alternative exists only as a side note in `instructions` text
      ("Alone: simulate both sides aloud"), not a distinct guided flow.

## Phase 7 -- intelligent study planner and progress system

- [ ] Not started this session. There is no planner page/logic that reads competency evidence,
      prerequisites, or due reviews to recommend a next activity. Whatever exists predates this
      session's redesign and was not audited against this phase's criteria.

## Phase 8 -- product and interface redesign

- [x] Progress page: one new "Competencies (CEFR A1 can-dos)" card (first slice only).
- [ ] Dashboard, learning path, lesson interface, onboarding, landing page, vocabulary/grammar/
      practice/assessments/partner/resources/settings sections: **not touched this session**
      beyond what already existed before the redesign began. None of this phase's specific
      requirements (German special-character keyboard, resume functionality, de-emphasizing
      calendar-week framing, etc.) have been verified or implemented against the new architecture.

## Phase 9 -- mobile access, authentication, invitations

- [ ] Not addressed this session. Earlier-session work (per prior commits, e.g. invitation email
      tracking/confirmation visibility) is unverified against this phase's specific checklist in
      this pass. `[blocked]` for anything requiring real email delivery, Netlify visibility
      changes, or DNS -- explicitly out of scope without the project owner's approval regardless.

## Phase 10 -- retire obsolete architecture

- [ ] Not started. Premature in any case: `lesson_progress` cannot be retired or deprioritized
      (Phase 4) until the competency model actually replaces it as the primary signal somewhere.

## Phase 11 -- comprehensive end-to-end verification

- [x] `npx supabase db reset` clean on every schema change this session.
- [x] Full unit+integration suite: 119/119 passing as of `85d6b4c`.
- [x] `npx eslint .` clean.
- [x] `npm run build` succeeds.
- [ ] **No browser-driven E2E test (Playwright or otherwise) has been run this session.** No
      verification tool for live browser interaction is available in this environment; this is an
      explicitly unverified area per the brief's own instruction ("never substitute a successful
      static build for actual browser verification") -- recorded here, not glossed over.
- [ ] Accessibility (keyboard nav, touch, color contrast) verification: not performed.
- [ ] Dependency audit (`npm audit` or equivalent): not run this session.

## Phase 12 -- documentation and release readiness

- [x] `docs/EDUCATIONAL_ARCHITECTURE.md`, `docs/A1_SYLLABUS.md`, `docs/SECURITY.md` kept current
      with every change made this session, including honest "not yet done" notes.
- [x] This checklist.
- [ ] `docs/CURRICULUM.md` still describes the pre-redesign 16-week plan and has not been
      reconciled with the new architecture or the week-17 addition.
- [ ] A consolidated production release checklist for this redesign specifically has not been
      written (the existing `docs/DEPLOYMENT_CHECKLIST.md` predates it).
- [ ] A2-B2 roadmap document: not written.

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
