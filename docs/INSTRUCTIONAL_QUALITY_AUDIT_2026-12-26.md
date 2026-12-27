# Instructional Quality, Interactive Learning and Technical Improvement — 26 December 2026

Report on the local implementation of the instructional-quality brief. **Everything in this report
was done locally only.** No production data was read or written, no migration was applied
to production, nothing was pushed, committed or deployed, and no DNS or hosting setting was changed.

> **Update, same day (stabilization phase):** see
> [RELEASE_READINESS_2026-12-26.md](./RELEASE_READINESS_2026-12-26.md). It adds stable exercise
> identity (00050), resolves the deferred wording, moves assessment scoring to the server (00051),
> adds security headers, and **replaces section 15 below** with the current release procedure and a
> GO/NO-GO recommendation. Status rows changed by that phase are marked *(updated)*.

## 1. Status legend and summary board

| Status | Meaning |
|---|---|
| **Verified** | Implemented, and checked by an automated test or a command run in this pass |
| **Awaiting manual verification** | Implemented and tested for behaviour; a person still has to check something tests cannot (listening, real devices, screen readers) |
| **Partial** | Some of the request is done; the rest is listed |
| **Blocked / needs approval** | Needs a decision or an action this pass was not allowed to take |
| **Not started** | Not attempted |

| Area | Status |
|---|---|
| Phase 1 audit, with counts and evidence (§3) | Verified |
| Phase 2 language corrections named in the brief: GP2, GP9, greetings, GP13, GP14, GP16, phone numbers (§4) | Verified (DB regression tests) |
| Phase 2 wider sweep, about 40 further corrections (§4, Appendix) | Verified for the text; **native-speaker review advised** for items in §13 |
| Phase 3 interactive alphabet matrix: behaviour, keyboard, layout, no progress writes (§5) | Verified (unit + real-browser E2E with a mocked speech engine) |
| Phase 3 pronunciation quality of each letter name | **Awaiting manual verification.** Nobody has listened to it |
| Phase 4 reusable components: number grid, conjugation, comparison and dialogue (§6) | Verified |
| Phase 4 specific lesson objectives: 26 descriptions (§7) | Verified |
| Phase 5 assessment results, retakes, self-assessment separation and remediation (§8) | Verified |
| Phase 5 server-side grading of assessments *(updated)* | Verified: 00051 computes assessment scores in the database. Answer keys are still readable (recommended follow-up) |
| Phase 6 automated QA (§10) | Verified; see §10 for exact results |
| Phase 6 screen-reader and physical-device testing | Awaiting manual verification |
| Phase 7 hosting evaluation and plan (§12) | Verified research; **no migration** (as instructed) |
| Production rollout of 00049–00051 and content *(updated)* | **Blocked:** fresh backup + restore rehearsal, listening check, and your approval (see the release readiness report) |

## 2. Scope, constraints and environment

- **Stack, as found:**
  - Next.js 16.5.3 static export (`output: "export"`), React 19.3, Tailwind 4, shadcn/ui, Supabase.
  - The code is **JavaScript, not TypeScript** as the brief assumed.
  - No server-side features were added.
- **Database:**
  - All work used the local Supabase Docker database (127.0.0.1:54322).
  - The Supabase CLI in this folder is linked to the production project. Every command used `--local`, and no `--linked` or `db push` command was run.
- **Content:**
  - The A1 content is installed by operator functions: `reconcile_a1_curriculum()` (00046), then `apply_a1_pedagogy_updates()` (00047), and now `apply_a1_quality_corrections()` (00049, new).
  - Fresh databases run all three through `seed.sql`.
  - Existing databases run them through `supabase/verification/reconcile_review.psql`, which never commits by itself.
- **Production state** (from the 26 Dec read-only preflight in RELEASE_READINESS, not re-queried this pass):
  - Migrations are applied through 00048.
  - Content is still the original six-lesson baseline.
  - So none of the Unit 0–17 content, nor this pass's corrections, is live yet.
- **Existing uncommitted work** was preserved. Nothing was discarded or reverted.

## 3. Phase 1 audit (prioritized, with evidence)

Local counts before changes:
- 18 units, 60 lessons, 371 exercises, 230 vocabulary rows.
- 27 competencies, 21 prerequisites, 16 grammar patterns, 8 assessments, 45 assessment questions.

After this pass: **372 exercises** (+1 listening practice) and **47 assessment questions** (+2). Nothing else changed.

**High priority. These taught learners something wrong, or graded a correct answer as wrong. All fixed (§4).**
1. **GP2.** Said kommen and sprechen are both regular for ich/du/er. In fact sprechen changes its stem: du sprichst, er spricht.
2. **GP9.** Said possessives agree with the noun "not with the owner". In fact the stem shows the owner and the ending matches the noun.
3. **Lesson 1.1.** Claimed a name is "never" asked with sein, and gave a wrong analysis of "Wie geht es dir?". In fact "Wie ist dein Name?" and "Ich bin Anna." are both correct.
4. **GP13 and lesson 13.1.** Stated "never eine Lehrerin" as an absolute rule. It is a strong default, not a law ("Sie ist eine gute Lehrerin.").
5. **GP14, plus three exercises and one vocabulary row.** Put an English-style comma after "Mit freundlichen Grüßen".
6. **GP16 and lesson 17.1.** Said "never mögen + verb". The construction exists, mostly negated; verb + gern is the clearer choice for A1.
7. **Phone numbers.** Taught digit-by-digit as "the normal German convention". It is one clear convention; grouping digits in pairs is common too.
8. **Grading.** Exercise 0.1.5 rejected "Eszett", and diagnostic item 2.2 rejected "heisse" from learners without a ß key.
9. **Vocabulary examples.**
   - "mit einer drei": the number noun must be capitalized.
   - "Wie ist die Uhrzeit?": unnatural.
   - "eins" example used "eine".
   - "das Brot" translation.
   - A house-number "null" example.
   - The "I have 20 years" error was attributed to English speakers.

**Medium priority. Instructional design.**
10. **Alphabet lesson.** A dense list of 30 letters with English sound-alike spellings, no per-letter audio, ß described only by its sound, and the Practice / Your turn / Check steps out of order. Rebuilt (§5).
11. **Generic lesson descriptions.** 23 lessons used the same template wording. Replaced with specific objectives (§7).
12. **Explanation cards collapsed after Continue,** so a learner could not look back at the material. They now stay visible.
13. **Assessment results.**
    - Results showed only a blended total, and self-ratings were mixed into the score.
    - There were no explanations, no retake option, and no link back to lessons.
    - The "A1 Level Review" read like an exam and ignored Unit 17.
    - All fixed (§8).
14. **Assessment reliability bugs.**
    - Errors from `submitAnswer` were silently ignored.
    - `maybeSingle()` would fail once a learner had more than one graded attempt.
    - Self-scores were not clamped to their maximum.
    - Double-submit was possible.
    - All fixed.

**Lower priority, or documented only.**
15. **Unit 1 asks "Woher kommt er?" before Unit 2 teaches it.** It is recognition only. Left as is.
16. **Unit 2's worked example uses a weil clause,** which is early for A1. Flagged for content review, not changed.
17. **"Komplettiere: …" prompts.** "Ergänze …" is more idiomatic. Deferred: the prompt text is the reconciliation key (§11).
18. **Exercise 0.1.4's prompt capitalizes "im Englischen Alphabet".** The displayed question text was corrected; the prompt is a key, so it is deferred.
19. **Grading runs in the browser only,** mirrored by `grade_exercise_attempt`. This is a known limitation (docs/SECURITY.md).
20. **`netlify.toml` sets no security headers** (§12).
21. **Checked and found fine:**
    - Hints are never rendered, so they cannot leak answers.
    - Mastery doesn't depend on lesson stage.
    - Doubled articles in vocabulary headwords are already handled by `vocabularyLabel`.

## 4. Phase 2 language-accuracy corrections

Every correction lives in one reviewed source file, `scripts/a1-quality-corrections.mjs`. Each entry carries a `reason` and, where one exists, a `ref`. `scripts/generate-quality-corrections.mjs` turns that file into the migration `supabase/migrations/00049_a1_quality_corrections.sql`.

How the migration's function `apply_a1_quality_corrections()` behaves:
- It is idempotent: running it twice changes nothing the second time.
- It identifies every row by its natural key, so no IDs change.
- Each text replacement is skipped if the new text is already there. It **fails with "Content drift"** if neither the old nor the new text is found, so it can never silently overwrite text someone else changed.
- Execution is revoked from public, anon, authenticated and service_role.

The named corrections:

| Item | Before | After | Reference |
|---|---|---|---|
| GP2 | Both verbs "regular" for ich/du/er | kommen regular; sprechen e → i: du sprichst, er/sie/es spricht (full paradigm). Also a conjugation table for both verbs in lesson 2.1 | Standard paradigm (Duden conjugation tables) |
| GP9 | Agrees with the noun "not with the owner" | The stem shows the owner (mein/dein/sein/ihr/unser/euer/Ihr); the ending matches the owned noun's gender, number and case. Comparison table added | Duden Grammatik, Possessivartikel |
| Greetings 1.1 | "never a form of sein"; wrong "Wie geht es dir?" analysis | "Wie heißt du?" and "Wie ist dein Name?" both ask a name; "Ich bin Anna." is correct; "Wie geht es dir?" uses gehen + dative. heißen/sein comparison table | Standard usage |
| GP13 / 13.1 | "never eine Lehrerin" | The article is normally omitted ("Ich bin Lehrerin."), and appears when the job is described ("eine gute Lehrerin") | Duden Grammatik |
| GP14 / 14.x | "Mit freundlichen Grüßen," | No comma; the name goes on the next line | Duden, *Richtiges und gutes Deutsch* (Band 9): no punctuation after the closing greeting |
| GP16 / 17.1 | "never mögen + verb" | verb + gern preferred; mögen + infinitive exists, mostly negated | Duden "mögen" |
| Phone numbers 0.2 | "normal German convention" | Digit-by-digit is a clear convention for beginners; pairs are common; asking for single digits is always fine | No authoritative norm found. **Presented as a convention, deliberately** |
| Eszett 0.1 | ß described as "ss sound" only | ß = "Eszett" / "scharfes S"; the name is not the same as the sound; "Eszett" accepted in 0.1.5 | Duden "ß" |
| Müller | — | Both M-Ü-L-L-E-R and M-Ü-doppel-L-E-R are shown and accepted as correct | Standard spelling practice |

The full list of before and after text, generated from the source file, is in the **Appendix**.

**Regression tests:** `tests/integration/language-accuracy.test.js` runs against the reconciled local database. It asserts:
- the corrected forms are present;
- the absolute claims, the comma and the lowercase "drei" are absent;
- the alphabet lesson has its interactive block and stages in the right order;
- "Eszett" is accepted;
- both Müller spellings are present.

## 5. Phase 3 interactive alphabet matrix

Lesson: *The German Alphabet and Spelling Your Name* (Unit 0, lesson 1).

**Layout and tiles**
- All **30 characters** (A–Z, Ä, Ö, Ü, ß) sit in **one responsive grid**, with no tabs, carousel or paging.
  - 5 columns on narrow screens and 6 from about 19rem of container width.
  - Tiles are at least 44 × 56 px.
- Each tile is a real `<button>`:
  - aria-label "Letter C. Play German pronunciation";
  - the character is marked `lang="de"`;
  - Enter and Space play it.
- The playing tile shows a ring, an icon and an sr-only "Playing" label. It is never shown by colour alone.
  - Its pulse is `motion-safe` only.
  - An aria-live region announces the playing letter.

**Playback**
- **One sound at a time.** A new click cancels the current utterance first, and a run token cancels Play all sequences.
- **Play all** and **Stop**, plus a **Normal / Slow** toggle:
  - speech rates 0.9 and 0.6;
  - a pause of 400 ms or 700 ms between letters.
- Each letter is spoken as its German name: Be, Ze, Jott, Fau, We, Ypsilon, Zett, Eszett, …
  - The data is in `src/lib/speech.js`, `GERMAN_ALPHABET`.
  - The English sound-alike spellings were removed from the lesson text.

**German voice**
- The app explicitly picks a German voice: only `de-*` voices, preferring de-DE.
- Voices that load late (`voiceschanged`) are handled with a 2 s wait.
- **If no German voice exists, audio is turned off with a visible note.** It is never played in another language.
- A failed utterance shows "The audio could not play. Please try again."
- Playback stops when the learner leaves the page or the tab becomes hidden.
- The same hook (`src/hooks/use-german-speech.js`) now drives the existing `SpeakButton`, so every audio button across the app gets the German-voice-only rule.

**Teaching content and sequence**
- ß is taught as **Eszett / scharfes S**, and the lesson explains the difference between a letter's name and its sound (W "we" vs *Wasser*).
- The sequence is now Learn → Example → Practice → Your turn → Check:
  - **Learn:** the alphabet explanation with the matrix.
  - **Example:** the reception-desk dialogue, now a dialogue viewer with translation and register label.
  - **Practice:**
    - multiple choice;
    - the Eszett fill-in;
    - a **new** "Welche Buchstaben hörst du?" item (G/J/W, a common confusion);
    - the umlaut listening item.
  - **Your turn:** spell your own name, with a partner option. Self-assessed.
  - **Check:** an unfamiliar spelled name (Keller).
- IDs, exercise attempts and progress rows are preserved. Tested on four database starting states (§11).

**Progress**
- **Audio never creates progress.** The E2E test counts zero `exercise_attempts` writes from audio clicks, and exactly one from Continue.

**Not verified: pronunciation.** Tests use a mocked speech engine and check *which text* is sent, in *which language*, at *which rate*. **Nobody has listened to the output.** Whether "Ä", "E", "I" or "Eszett" sounds right depends on each device's German voice (§13).

## 6. Phase 4 reusable teaching components

The components are in `src/components/teaching/` and are data-driven from optional JSONB keys (schema in docs/CURRICULUM.md → "Interactive teaching blocks"). Rows without the keys render exactly as before.

- `AudioMatrix`: the shared grid behind the alphabet and numbers.
- `NumberGrid`: 0–20 (lesson 0.2), tile labels like "17, siebzehn".
- `ConjugationTable`: marks changed forms with text, not colour alone, and has a 44 px listen button per row.
  - Used in lesson 2.1 for kommen and sprechen.
- `ComparisonTable`: German columns get `lang="de"`.
  - Used for heißen vs sein (1.1) and possessive stem vs ending (9.1).
- `DialogueViewer`: per-line audio, Play dialogue / Stop, Slow toggle, English translation toggle and register label.
  - Any `worked_example` or `modelDialogue` with two or more speakers and "Speaker: text" lines uses it automatically.

## 7. Specific lesson objectives

26 lesson descriptions were rewritten as concrete, can-do objectives: all 23 generic ones, plus 0.1, 0.2 and 1.1. See Appendix E. The wording keeps two claims honest:
- Lesson 12.3 says "language practice, not medical advice".
- Nothing claims official CEFR certification.

## 8. Phase 5 assessments and progress

**Results screen** (`src/app/(app)/assessments/page.js`, `src/lib/assessment-summary.js`):
- The auto-graded score is shown as raw and percentage: "1 of 4 correct · 25%", plus points and the unanswered count. It is **separate from** the self-assessed writing and speaking, which are labelled as the learner's own rating.
- Every item shows:
  - the learner's answer;
  - the correct answer for auto-graded items;
  - the explanation;
  - its status: correct, incorrect, not answered, self-assessed, or added after this attempt.
- **Recommended review** links each missed item to the lessons of its unit (`content.review_unit`).
- **Retake** starts a new attempt. Earlier attempts are kept, and the list shows the attempt count and "See results".
- **Unanswered items** are warned about before submitting, and counted as 0 with a clear note.

**Labelling and scoring rules**
- The final review is now titled **"Cumulative A1 Review: Units 1-17"** and grouped as "Cumulative review", with a note that it is practice, not an official exam.
  - Two items were added: Unit 17 gern and a listening item.
  - Older attempts show those two as "added after this attempt", not as missed.
- Speaking is never marked mastered from clicks. It remains self- or partner-assessed, and mastery is computed only from auto-graded types.
- The Progress page labels history totals "(includes any self-ratings)".

## 9. Accessibility

- All new controls are native buttons with accessible names and visible focus. Toggles use `aria-pressed`.
- Every German text node is marked `lang="de"`, so screen readers can switch language.
- Active and changed states are shown with text or an icon, not colour alone. Animation respects `prefers-reduced-motion`.
- Audio errors and the missing-voice state are announced via an alert or status message.
- axe-core (WCAG 2 A/AA) scans run in `tests/e2e/accessibility.spec.js`. Two failures this pass came from the tests, not the UI (§10).
- **Not done:** manual screen-reader testing (NVDA/VoiceOver/TalkBack). Automated axe checks are not a full accessibility certification.

## 10. Phase 6 QA results

| Check | Result |
|---|---|
| `npm run test` (unit + integration against local DB) | **221 passed / 34 files** |
| Unit tests alone | 102 passed / 12 files |
| `npx eslint` | Clean |
| `npm run build` | 20/20 static pages; no server routes |
| `node scripts/test-curriculum-reconciliation.mjs` | PASS, 4 starting states (original-six, partial, redesigned, expanded-partial). Checks parity, ID preservation, learner records and a repeat run (no changes). Expanded parity 60 lessons / 372 exercises |
| `node scripts/test-release-gate.mjs` | PASS. 3 negative cases blocked and rolled back; review script and gates pass |
| `npx supabase db reset --local` | Migrations through 00049 + seed apply cleanly; function run twice with no changes |
| Migration regeneration | Byte-identical to the committed-to-disk 00049 |
| E2E `tests/e2e/interactive-teaching.spec.js` | **10/10 passed** (desktop Chromium + Pixel 5 profile) |
| E2E full suite (`E2E_PORT=3418 npm run test:e2e`, fresh local DB, static export) | First run: **92 passed, 3 failed, 1 skipped** (skip is a mobile-only test, by design). All 3 failures were in `accessibility.spec.js` (see below). After the fixes, `accessibility.spec.js` re-run: **14/14 passed**. The full suite was not re-run end to end after that fix |

**Viewports and themes.** The E2E layout test checks for no horizontal overflow and tiles of at least 43 × 44 px at 320, 390, 768 and 1280 px, and captures light and dark screenshots.

**Fixes this pass required in existing tests** (UI wording changed on purpose; no checks were loosened):
- Assessment tests now expect the separate auto/self scores and "Answer review".
- The flashcard test's ß option click is scoped to its label, because the lesson now contains several ß characters.
- The lesson axe scan now waits for the onboarding toast to finish fading out. Mid-fade, the toast's blended text measured 4.36:1, a timing artifact, not a colour change. The contrast rule itself is unchanged.

## 11. Database integrity and identity

- **Append-only:** no applied migration was edited. 00049 is new.
- **No schema change:** all new data is optional JSONB keys and ordinary rows. RLS and grants are unchanged.
  - The new function is a SECURITY INVOKER operator function with all EXECUTE grants revoked.
  - Both permission tests (`curriculum_acceptance.sql`, `curriculum-transition-permissions.test.js`) were extended to cover it.
- **Natural keys are never edited.** The reconciler matches rows by them, so editing one would make a later reconcile insert a duplicate. The keys:
  - exercise: lesson + type + prompt
  - lesson: module + sort order
  - vocabulary: lesson + German word
  - assessment question: assessment + sort order
  - grammar pattern: code

  This is why the "Englischen" capitalization, the "Komplettiere" wording and the "weh tun" headword are documented rather than changed.
- **Learner records** (attempts, progress, flashcards, assessment attempts) are preserved. The reconciliation harness checks this on every starting state.
- **Acceptance counts are now 18/60/372/230/27/21/16/8.** They are updated in `curriculum_assertions.sql` and the harness.

## 12. Phase 7 hosting evaluation (summary)

Full research, limits, sources, capacity estimate, staging configuration, migration checklist and rollback plan are in [HOSTING_EVALUATION_2026-12-26.md](./HOSTING_EVALUATION_2026-12-26.md).

**Recommendation: stay on Netlify for now.**
- First check whether the account is on the legacy Free plan or the credit-based Free plan.
- On the credit-based plan, deploys dominate credit use. About 1,000 active learners per month could exceed 300 credits, and running out pauses the site.
- Prepare Cloudflare (Pages or Workers static assets) as the scale option. Both serve this export with no Functions.
- Add security headers, whichever host is used.

**Nothing was created, connected or changed on either host.**

## 13. Remaining limitations, risks and items needing native-speaker review

- **Pronunciation (awaiting manual verification).** Listen on at least:
  - Windows Edge/Chrome;
  - macOS/iOS Safari;
  - Android Chrome.

  Check the single vowels (A, E, I, O, U), Ä/Ö/Ü, "Eszett", "Ypsilon", the spelled transcripts ("S. C. H. A-Umlaut. F. E. R."), the slow rate, and the numbers 0–20.
- **Device voices vary.** Some systems have no German voice installed. The app then disables audio and says so; learners may need to add a German voice in their OS settings.
- **Native-speaker review advised:**
  - "Ich bewerbe mich für/um …";
  - "Krankenschwester" vs "Pflegefachfrau";
  - the phone-number grouping wording;
  - the weil clause in Unit 2;
  - all new example sentences in the Appendix.
- **Deferred because the text is a key:** "im Englischen Alphabet" (prompt), "Komplettiere" → "Ergänze", "weh tun" headword. Changing them needs a key-migration design, which needs approval.
- **Grading runs in the browser.** Assessment totals and lesson grading can be manipulated by a determined learner. Moving them to the server is an architecture change, not started, needs approval.
- **`total_score` in `assessment_attempts` still blends self-ratings.** The UI now separates them; changing the stored meaning would need a schema decision.
- **Security headers:** none set yet. Proposed in the hosting doc, not applied.

## 14. Screenshots

These are produced by `tests/e2e/interactive-teaching.spec.js` under `test-results/<test-folder>/`, regenerated on every run and git-ignored:
- `alphabet-matrix.png` (whole lesson);
- `alphabet-320px-light.png` and `alphabet-390px-light.png`;
- `alphabet-390px-dark.png`;
- `alphabet-lesson-1280px-dark.png`;
- `numbers-dialogue-320px.png`;
- `diagnostic-results.png`.

## 15. Deployment and rollback plan (needs your approval; nothing done)

1. Review and commit the local changes. Nothing has been committed.
2. Take a production backup or snapshot and run the read-only preflight from RELEASE_READINESS_2026-12-23.md.
3. Apply migration **00049** to production. It defines a function only; it changes no data and no schema.
4. In one interactive session, run `supabase/verification/reconcile_review.psql`. It now runs these in order:
   1. `reconcile_a1_curriculum()`
   2. `apply_a1_pedagogy_updates()`
   3. `apply_a1_quality_corrections()`
   4. acceptance queries, expecting **18/60/372/230/27/21/16/8**
   5. learner-row preservation checks

   Type `COMMIT` only if every check passes; otherwise `ROLLBACK`.
5. Deploy the static build through the existing Netlify flow, ideally as a Deploy Preview first.
6. Smoke test:
   - the alphabet and numbers lessons with audio on a real device;
   - one assessment submit, results and retake;
   - the Progress page.

**Rollback**
- **Before COMMIT:** `ROLLBACK`.
- **After COMMIT:** restore from the step 2 backup, or re-deploy the previous Netlify build. The frontend keeps working with content that lacks the new optional keys.
- The 00049 function can stay; it is inert unless an operator calls it.

## 16. Files changed

**New**
- `src/lib/speech.js`
- `src/hooks/use-german-speech.js`
- `src/components/teaching/audio-matrix.jsx`
- `src/components/teaching/teaching-blocks.jsx`
- `src/lib/assessment-summary.js`
- `scripts/a1-quality-corrections.mjs`
- `scripts/generate-quality-corrections.mjs`
- `supabase/migrations/00049_a1_quality_corrections.sql`
- `tests/unit/speech.test.js`
- `tests/unit/alphabet-matrix.test.js`
- `tests/unit/assessment-summary.test.js`
- `tests/integration/language-accuracy.test.js`
- `tests/e2e/interactive-teaching.spec.js`
- `docs/HOSTING_EVALUATION_2026-12-26.md`
- this report

**Modified**
- `src/components/exercises/exercise-runner.jsx`
- `src/components/exercises/speak-button.jsx`
- `src/app/(app)/assessments/page.js`
- `src/app/(app)/progress/page.js`
- `src/lib/queries/assessments.js`
- `supabase/seed.sql`
- `supabase/verification/{reconcile_review.psql, curriculum_assertions.sql, curriculum_acceptance.sql}`
- `scripts/test-curriculum-reconciliation.mjs`
- `tests/integration/curriculum-transition-permissions.test.js`
- `tests/e2e/{assessments, lesson-and-flashcards, accessibility}.spec.js`
- `docs/{CURRICULUM, DEPLOYMENT, TESTING}.md`

---

## Appendix — every content correction (generated from `scripts/a1-quality-corrections.mjs`)

### A. Exercise corrections

#### Unit 0, lesson 1 — explanation: "The German alphabet, umlauts and ß"

- **Why:** Replace dense letter list with English phonetic approximations by the interactive 30-letter matrix; present 26 basic Latin letters + 3 umlaut letters + ß; teach ß as Eszett/scharfes S; separate letter names from sounds; show both valid Müller spellings.
- **Reference:** Duden "ß" entry (Eszett, scharfes S); Duden letter-name entries
- Set `content.body`: Tap any letter to hear its German name. Listen and repeat as often as you like. You do not need to memorize the entire alphabet today. ⏎  ⏎ German uses the 26 basic Latin letters you already know, three umlaut letters (Ä…
- Set `content.interactive`: {"kind":"alphabet_matrix"}
- Set `content.examples`: [{"de":"Ich heiße Müller: M-Ü-L-L-E-R.","en":"My name is Müller: M-Ü-L-L-E-R. Saying every letter is correct."},{"de":"Ich heiße Müller: M-Ü-doppel-L-E-R.","en":"Also correct: \"doppel-L\" (double L) names a doubled lett…
- Set `content.notes`: ["When spelling, Ä, Ö and Ü are often called A-Umlaut, O-Umlaut and U-Umlaut.","Audio uses a German voice on your device. It is a practice aid: listen to German speakers too whenever you can."]
- Removed `content.audio_text`

#### Unit 0, lesson 1 — explanation: "Worked example: spelling your name at a reception desk"

- **Why:** Add an English translation and register label for the dialogue viewer.
- Set `content.worked_example_en`: Reception: Hello! What is your name? ⏎ Guest: My name is Schäfer. ⏎ Reception: Could you spell that, please? ⏎ Guest: Yes: S. C. H. A-umlaut. F. E. R. ⏎ Reception: Thank you very much!
- Set `content.register`: Formal (Sie)

#### Unit 0, lesson 1 — multiple_choice: "Welcher Buchstabe hat KEINE Entsprechung im Englischen Alphabet?"

- **Why:** Explanation now names ß correctly. (The prompt's capital "Englischen" is a known error that cannot be changed here: the prompt is the row's reconciliation key.)
- Set `content.question`: Welcher Buchstabe hat KEINE Entsprechung im englischen Alphabet?
- Set columns: {"explanation":"\"ß\" (Eszett or scharfes S) exists only in German. \"k\" and \"y\" exist in both alphabets, even though their German names differ."}

#### Unit 0, lesson 1 — fill_blank: "Das Wort "Straße" wird mit einem ___ geschrieben."

- **Why:** "mit einem Eszett" is equally correct and was rejected.
- **Reference:** Duden "ß": Eszett, scharfes S
- Set columns: {"correct_answer":{"accepted":["scharfen S","scharfes S","ß","Eszett","Esszett"]},"explanation":"ß is called \"Eszett\" or \"scharfes S\": \"mit einem scharfen S\" and \"mit einem Eszett\" are both correct. Inside a word…

#### Unit 0, lesson 1 — listening_comprehension: "Hör zu: Welcher Umlaut ist das?"

- **Why:** Sequence: recognizing letters from audio is guided Practice, before Your turn.
- Set columns: {"stage":"guided_practice","sort_order":7}

#### Unit 0, lesson 1 — speaking_prompt: "Buchstabiere deinen eigenen Namen."

- **Why:** Sequence: spelling your own name is "Your turn" with an explicit partner option; self-assessment is not a Check.
- Set `content.instructions`: Say "Ich heiße ..." with your own or a fictional name, then spell it with German letter names. Use the alphabet above whenever you need it. With a study partner: spell your name while your partner writes it down, then sw…
- Set columns: {"stage":"independent_practice","sort_order":8}

#### Unit 0, lesson 1 — listening_comprehension: "Hör zu und beantworte die Frage."

- **Why:** Sequence: understanding an unfamiliar spelled name, without the model, is the lesson Check.
- Set columns: {"stage":"assessment","sort_order":9,"prompt_en":"Check: listen to a name being spelled and choose how it is written.","explanation":"\"Doppel-L\" means two Ls: K-E-L-L-E-R. Saying both Ls (K-E-L-L-E-R) is an equally cor…

#### Unit 0, lesson 2 — explanation: "Counting 0-20 in German"

- **Why:** Add the interactive 0-20 number grid; present digit-by-digit telephone reading as a reliable beginner convention, not the only one.
- Replaced in `body`: “A German phone number is normally read digit by digit, not as a date-like number ("null-eins-fünf" rather than "fifteen").” → “For telephone numbers, saying each digit separately ("null, eins, fünf ...") is a clear, reliable convention for beginners. Many German speakers also group digits in pairs ("null eins, fünfzehn ..."); you can always ask …”
- Replaced in `examples,2,en`: “My number is zero-seven-one ... -- phone numbers are read one digit at a time.” → “My number is zero-seven-one ... -- one digit at a time is always understood.”
- Set `content.interactive`: {"kind":"number_grid","from":0,"to":20}

#### Unit 0, lesson 2 — explanation: "Worked example: exchanging phone numbers"

- **Why:** Digit-by-digit is a convention, not the only norm; add translation for the dialogue viewer.
- Replaced in `notes,0`: “Omar reads his number digit by digit, not grouped as larger numbers -- the normal German convention.” → “Omar reads his number digit by digit -- a clear convention for beginners. Some speakers group digits in pairs instead; asking for single digits is always fine.”
- Set `content.worked_example_en`: Lena: What is your phone number? ⏎ Omar: Zero-one-seven-six, two-three-four, five-six-seven. ⏎ Lena: Can you repeat that, please? Slower, please. ⏎ Omar: Zero. One. Seven. Six. Two. Three. Four. Five. Six. Seven. ⏎ Lena:…
- Set `content.register`: Informal (du)

#### Unit 1, lesson 1 — explanation: "Grammar focus: "heißen" vs. "sein", and greetings by time of day"

- **Why:** Remove the false claim that asking a name never uses "sein" (contradicted by exercise 1.1.6 "Wie ist dein Name?"); "Ich bin Anna" is valid; "Wie geht es dir?" uses gehen.
- **Reference:** Goethe-Institut A1 introductions; Duden "heißen", "Name"
- Replaced in `body`: “"heißen" (to be called) gives a name, and "sein" (to be) describes a state, like how someone is doing. Asking for a name uses "Wie heißt du?", never a form of "sein".” → “"heißen" (to be called) gives a name, and "sein" (to be) says who or what someone is ("Ich bin Anna.", "Ich bin müde."). To ask a name, "Wie heißt du?" is the most common question; "Wie ist dein Name?" is also correct. T…”
- Replaced in `examples,1,en`: “How are you? (informal -- a set phrase, not "Wie bist du?")” → “How are you? (informal) -- a fixed expression built on "gehen" (literally "how goes it for you?"), not on "sein".”
- Set `content.interactive`: {"kind":"comparison_table","caption":"heißen or sein?","columns":["","heißen","sein"],"germanColumns":[1,2],"rows":[["Meaning","to be called","to be"],["Say your name","Ich heiße Anna.","Ich bin Anna."],["Ask a name","Wi…

#### Unit 1, lesson 1 — explanation: "Worked example: a real greeting exchange"

- **Why:** Note implied "sein" is wrong for names; add translation for the dialogue viewer.
- Replaced in `notes,0`: “Anna opens with the informal "Hallo!" then gives her name with "heiße", not a form of "sein".” → “Anna opens with the informal "Hallo!" then gives her name with "heiße". "Ich bin Anna" would also be correct.”
- Set `content.worked_example_en`: Anna: Hello! My name is Anna. What is your name? ⏎ Ben: Hello Anna, my name is Ben. How are you? ⏎ Anna: I am fine, thanks! And you? ⏎ Ben: Fine too, thanks. See you later! ⏎ Anna: Bye, Ben!
- Set `content.register`: Informal (du)

#### Unit 1, lesson 1 — fill_blank: "Komplettiere: Wie ___ dein Name? (sein)"

- **Why:** Clarify that both name questions are valid and that "Wie geht es dir?" uses gehen.
- Set columns: {"explanation":"\"sein\" (to be): ich bin, du bist, er/sie/es ist, wir sind, ihr seid, sie/Sie sind. \"Wie ist dein Name?\" and \"Wie heißt du?\" both ask for a name. To ask how someone is, German uses the fixed expressi…

#### Unit 1, lesson 1 — writing_prompt: "Schreib 3-4 Sätze: Stelle dich vor."

- **Why:** Sequencing: origin ("kommen aus") is taught in Unit 2, so it is optional here.
- Set `content.instructions`: Write 3-4 sentences introducing yourself in German: a greeting, your name, and how you are today. Optional: where you are from ("Ich komme aus ...") -- Unit 2 practises this fully.

#### Unit 2, lesson 1 — explanation: "Grammar focus: "kommen aus" and "sprechen""

- **Why:** Add conjugation tables (regular kommen vs stem-changing sprechen) and clarify origin vs residence.
- Replaced in `body`: “Saying where you live uses a different verb, "wohnen" ("Ich wohne in..."), which does not change for origin vs. residence -- the two can differ.” → “Saying where you live uses a different verb, "wohnen" ("Ich wohne in ..."). Where you come from and where you live can be different places.”
- Set `content.blocks`: [{"kind":"conjugation_table","verb":"kommen","translation":"to come (regular)","rows":[{"pronoun":"ich","form":"komme"},{"pronoun":"du","form":"kommst"},{"pronoun":"er/sie/es","form":"kommt"},{"pronoun":"wir","form":"kom…

#### Unit 3, lesson 1 — explanation: "Grammar focus: age with "sein", and numbers 0-21"

- **Why:** English speakers do not say "I have 20 years"; attribute the transfer error correctly.
- Replaced in `body`: “-- never with "haben" (to have) as English speakers might expect from "I have 20 years" in some other languages.” → “-- not with "haben" (to have). Speakers of languages that say "I have 20 years" (for example Spanish or French) often make this mistake.”

#### Unit 3, lesson 1 — explanation: "Worked example: a registration form"

- **Why:** Digit-by-digit telephone reading is a convention, not the only norm.
- Replaced in `notes,2`: “A German phone number is normally read out digit by digit, not as whole numbers.” → “Reading a phone number digit by digit is always understood; many speakers also group digits in pairs.”

#### Unit 9, lesson 1 — explanation: "Grammar focus: possessive articles and "haben" + accusative"

- **Why:** GP9 said possessives agree with the noun "not with the owner"; the stem depends on the owner and the ending on the owned noun.
- **Reference:** Duden Grammatik: Possessivartikel
- Replaced in `body`: “Possessive articles -- mein (my)” → “Two things decide a possessive article. The stem shows the owner (ich → mein-, du → dein-, er → sein-, sie → ihr-); the ending matches the owned noun's gender, number and case. Possessive articles -- mein (my)”
- Set `content.interactive`: {"kind":"comparison_table","caption":"Owner → stem; owned noun → ending (nominative)","columns":["Owner","der Bruder","die Schwester","die Eltern (plural)"],"germanColumns":[1,2,3],"rows":[["ich (my)","mein Bruder","mein…

#### Unit 13, lesson 1 — explanation: "Grammar focus: professions without an article, and "studieren" vs. "lernen""

- **Why:** Teach article omission as the normal beginner pattern without claiming the article is impossible.
- Replaced in `body`: “"Ich bin Lehrer" (not "Ich bin ein Lehrer"), unless the profession is further described ("Ich bin ein guter Lehrer").” → “"Ich bin Lehrer" is the normal way to state a job. Use this pattern as a beginner. An article appears when the profession is described ("Ich bin ein guter Lehrer") and in some other contexts.”

#### Unit 14, lesson 1 — explanation: "Grammar focus: "seit" + time, and formal letter structure"

- **Why:** German closing greetings take no comma; the name follows on its own line.
- **Reference:** Duden, "Richtiges und gutes Deutsch" (Band 9): the closing greeting stands without comma, full stop or exclamation mark
- Replaced in `body`: “closes with "Mit freundlichen Grüßen" followed by your name” → “closes with "Mit freundlichen Grüßen" on its own line -- with no comma after it -- and your name on the next line”

#### Unit 14, lesson 1 — explanation: "Worked example: a short application email"

- **Why:** Remove English-style comma after the closing greeting.
- **Reference:** Duden, "Richtiges und gutes Deutsch" (Band 9): the closing greeting stands without comma, full stop or exclamation mark
- Replaced in `worked_example`: “Mit freundlichen Grüßen, ⏎ Daniyal Khan” → “Mit freundlichen Grüßen ⏎ Daniyal Khan”

#### Unit 14, lesson 2 — reading_comprehension: "Lies die E-Mail und beantworte die Fragen."

- **Why:** Remove English-style comma after the closing greeting.
- **Reference:** Duden, "Richtiges und gutes Deutsch" (Band 9): the closing greeting stands without comma, full stop or exclamation mark
- Replaced in `passage`: “Mit freundlichen Grüßen, ⏎ Daniyal Khan” → “Mit freundlichen Grüßen ⏎ Daniyal Khan”

#### Unit 14, lesson 2 — writing_prompt: "Schreib eine kurze Bewerbungs-E-Mail (4-5 Sätze)."

- **Why:** Reference answer used a comma after the closing and ran the letter together on one line.
- **Reference:** Duden, "Richtiges und gutes Deutsch" (Band 9): the closing greeting stands without comma, full stop or exclamation mark
- Set `content.referenceAnswer`: Sehr geehrte Damen und Herren, ⏎ ich bewerbe mich für die Stelle als Lehrerin. Ich habe seit vier Jahren Erfahrung im Unterrichten. Ich freue mich auf ein Vorstellungsgespräch. ⏎ Mit freundlichen Grüßen ⏎ Lena Fischer

#### Unit 17, lesson 1 — explanation: "Grammar focus: "mögen" vs. "gern"/"lieber"/"am liebsten""

- **Why:** Verb + gern is the preferred beginner construction; "mögen" + verb is not impossible.
- **Reference:** Duden "mögen" (Bedeutung: Modalverb mit Infinitiv, besonders verneint: "ich mag nicht weggehen")
- Replaced in `body`: “"Ich lese gern" (I like reading), not "Ich mag lesen."” → “"Ich lese gern" (I like reading). Verb + gern is the most natural beginner pattern for activities. "mögen" + a verb does exist, mostly in negative statements ("Ich mag nicht tanzen"), but it is less common.”

#### Unit 17, lesson 1 — fill_blank: "Ich spiele ___ Fußball. (to like doing -- with a verb, not "mögen")"

- **Why:** Do not claim mögen can never take a verb.
- Set columns: {"prompt_en":"Complete: I like playing football. (use the small word that goes with the verb)","explanation":"\"gern\" (or the equally correct \"gerne\") goes with the conjugated verb \"spiele\". This is the clearest way…

### B. New exercise

- Unit 0, lesson 1: listening_comprehension "Hör zu: Welche Buchstaben hörst du?" (guided_practice, sort 6). Guided letter-recognition-from-audio practice requested for the Practice stage; targets the G/J and V/W confusions.

### C. Grammar patterns

- **GP2** — Said both verbs conjugate regularly for ich/du/er-sie-es; sprechen has an e → i stem change (taught correctly in the Unit 2 lesson).
  - Set: {"description":"\"kommen aus\" + a country names your origin; \"sprechen\" + a language names what you speak. \"kommen\" is regular (ich komme, du kommst, er/sie/es kommt). \"sprechen\" changes its stem vowel e → i for du and er/sie/es: ich spreche, du sprichst, er/sie/es spricht, wir sprechen, ihr sprecht, sie/Sie sprechen.","example_de":"Ich komme aus Bangladesch und spreche Bengalisch und Deuts…
- **GP3** — Misattributed the "I have 20 years" error to English speakers.
  - Set: {"description":"State your age with \"sein\" + a number + \"Jahre alt\": \"Ich bin zwanzig Jahre alt.\" German does not use \"haben\" for age -- a common transfer error for speakers of languages that say \"I have 20 years\"."}
- **GP9** — Said possessive articles agree with the noun "not with the owner": the stem depends on the owner, the ending on the owned noun. _Ref: Duden Grammatik: Possessivartikel_
  - Set: {"description":"A possessive article has two parts. The stem shows the owner: mein (ich), dein (du), sein (er/es), ihr (sie), unser, euer, Ihr. The ending matches the owned noun's gender, number and case, like \"ein\": mein Bruder, meine Schwester. After \"haben\", a masculine noun takes the accusative ending: einen/meinen Bruder.","example_de":"Das ist Annas Bruder: ihr Bruder. Das ist Toms Schwe…
- **GP12** — Duden recommends the one-word spelling "wehtun" ("weh tun" remains allowed). _Ref: Duden "wehtun"_
  - Set: {"description":"\"wehtun\" (Duden's preferred spelling; \"weh tun\" is also allowed) has the body part as its subject and an optional dative pronoun (\"Mein Kopf tut weh.\" / \"Mir tut der Kopf weh.\"); \"sich fühlen\" is reflexive and needs a pronoun matching the subject (ich fühle mich, du fühlst dich)."}
- **GP13** — Absolute claim "never eine Lehrerin" removed.
  - Set: {"description":"For an unmodified profession after \"sein\" or \"arbeiten als\", German normally leaves out the article (\"Ich bin Lehrerin.\") -- the pattern to use as a beginner. An article appears when the profession is described (\"Sie ist eine gute Lehrerin.\") and in some other contexts. \"studieren\" (a subject at university), \"lernen\" (a skill or language) and \"arbeiten als\" (a role) a…
- **GP14** — Example placed an English-style comma after "Mit freundlichen Grüßen". _Ref: Duden, "Richtiges und gutes Deutsch" (Band 9): the closing greeting stands without comma, full stop or exclamation mark_
  - Set: {"description":"\"seit\" (since/for) takes the dative, for a state that began in the past and still holds now. A formal letter/email opens with \"Sehr geehrte(r) ...,\" and closes with \"Mit freundlichen Grüßen\" -- with no comma after the closing -- followed by your name on the next line.","example_de":"Ich arbeite seit drei Jahren hier. … Mit freundlichen Grüßen","example_en":"I have been workin…
- **GP16** — Absolute claim "never mögen + a verb" removed; verb + gern taught as the preferred beginner construction. _Ref: Duden "mögen"_
  - Set: {"description":"\"mögen\" (to like) is mostly used with a noun: \"Ich mag Fußball.\" To say you enjoy an activity, the normal beginner pattern is verb + \"gern\" (\"Ich spiele gern Fußball\"), with \"lieber\" (prefer) and \"am liebsten\" (like most). \"mögen\" + a verb exists, mostly in negative statements (\"Ich mag nicht tanzen\"), but verb + gern is the clearer choice at A1."}

### D. Vocabulary

- Unit 3, lesson 1, **drei**: {"example_sentence_de":"Meine Telefonnummer beginnt mit einer Drei."}. Number noun must be capitalized: "mit einer Drei".
- Unit 3, lesson 1, **null**: {"example_sentence_de":"Die Vorwahl beginnt mit einer Null.","example_sentence_en":"The area code starts with a zero."}. Unnatural joke example.
- Unit 0, lesson 2, **null**: {"example_sentence_de":"Meine Nummer ist null eins sieben sechs …","example_sentence_en":"My number is zero one seven six …"}. House numbers are not read "null-fünf"; use a telephone context.
- Unit 3, lesson 1, **eins**: {"example_sentence_de":"Eins plus eins ist zwei.","example_sentence_en":"One plus one is two."}. Example used "eine", not the number word "eins".
- Unit 6, lesson 1, **die Uhrzeit**: {"example_sentence_de":"Kannst du mir die Uhrzeit sagen?","example_sentence_en":"Can you tell me the time?"}. "Wie ist die Uhrzeit?" is unnatural.
- Unit 4, lesson 1, **das Brot**: {"example_sentence_en":"I would like a loaf of bread, please."}. Translation: "ein Brot" is a loaf.
- Unit 14, lesson 1, **Mit freundlichen Grüßen**: {"example_sentence_de":"Mit freundlichen Grüßen\nDaniyal Khan","example_sentence_en":"Kind regards, Daniyal Khan (German: no comma after the closing; the name goes on the next line)"}. Comma after the closing greeting.
- Unit 0, lesson 1, **das scharfe S (ß)**: {"english_meaning":"the letter ß, called \"Eszett\" or \"scharfes S\"; in a word it sounds like a sharp s","example_sentence_de":"Straße schreibt man mit Eszett.","example_sentence_en":"\"Straße\" is written with ß (Esze…. Teach the letter name Eszett, not only "sounds like ss".
- Unit 12, lesson 1, **weh tun**: {"english_meaning":"to hurt (Duden prefers the spelling \"wehtun\"; \"weh tun\" is also allowed)"}. Duden recommends "wehtun"; the stored headword is a reconciliation key, so the note goes in the meaning.

### E. Lesson descriptions

| Unit.lesson | New description |
|---|---|
| 0.1 | Hear and recognize the German names of all 30 letters (A–Z, Ä, Ö, Ü, ß), spell your own name aloud, and understand a short name spelled to you. |
| 0.2 | Recognize and say the numbers 0–20, see how 13–19 are built, and give a phone number one digit at a time. |
| 0.4 | Link letters to sounds in everyday words (w, z, sch, ei, ie, ch, the umlauts and ß) and hear the difference between a letter's name and its sound. |
| 1.1 | Greet people at different times of day, introduce yourself with "Ich heiße ..." or "Ich bin ...", ask someone's name, and ask how they are. |
| 1.3 | Choose formal (Sie) or informal (du) German when you meet someone new, exchange names, and keep the same register through a short conversation. |
| 2.3 | Say which languages you speak, where you come from and where you live -- without assuming someone's language from their country. |
| 3.3 | Understand a phone number read aloud, fill in a short form (Vorname, Nachname, Wohnort), and ask for a repeat when you miss a digit. |
| 3.4 | Read a German date (day first, then month) on an invitation and confirm it aloud. |
| 3.5 | Build numbers from 21 to 1000 (einundzwanzig, hundert, tausend) and read a price back to check it. |
| 4.3 | Order a drink or snack politely with "Ich möchte ..." and correct an order that is wrong. |
| 5.3 | Ask for a size, understand a price in euros and cents, and say whether something fits or costs too much. |
| 5.4 | Shop from a short list: ask for quantities (ein Kilo, ein Liter, ein Stück), say what you need, and notice a missing item. |
| 6.3 | Say when two things happen in your day ("um ... Uhr", "am Montag") and in which order. |
| 7.3 | Understand and give a two-step direction (geradeaus, links, rechts) and ask for it more slowly when needed. |
| 8.3 | Read a departure board for destination, time and platform (Gleis), and ask for a ticket. |
| 9.3 | Describe a family member or friend in two or three short sentences with mein/meine, er and sie. |
| 10.3 | Ask about a room's size, price and features with "Es gibt ...", and understand a short room advert. |
| 10.4 | Compare two places to stay on one practical need at a time (price, dates, breakfast) and request a room. |
| 11.3 | Suggest a day and time, decline politely, offer an alternative, and confirm both the day and the time. |
| 12.3 | Say that you do not feel well, name a simple symptom, and ask for help or an appointment (language practice, not medical advice). |
| 13.3 | Say what you do or study ("Ich arbeite als ...", "Ich studiere ...", "Ich arbeite zurzeit nicht") and ask about someone else's work. |
| 14.3 | Write a short practical email: greeting, reason, one clear question, and "Mit freundlichen Grüßen" (no comma) with your name. |
| 15.3 | Say two things you did yesterday with high-frequency Perfekt chunks ("Ich habe gelernt", "Ich bin gegangen"). |
| 16.3 | Plan a visit by combining earlier skills: a meeting point, a date and time, transport, ordering and a confirmation. |
| 17.3 | Invite someone to a free-time activity with "Ich spiele gern ...", accept or decline, and suggest an alternative. |
| 17.4 | Describe the weather in simple phrases (es regnet, es ist sonnig) and change an outing to an indoor plan. |

### F. Assessment questions and assessments

- Assessment for unit 0, item 1: {"explanation":"\"Ä\" is called \"ä\" or \"A-Umlaut\" when you spell. \"doppel-a\" means two a's (aa).","review_unit":0}
- Assessment for unit 0, item 2: {"explanation":"\"siebzehn\" is 17: sieben loses \"-en\" before \"-zehn\". 70 is \"siebzig\".","review_unit":0}
- Assessment for unit 0, item 3: {"explanation":"\"buchstabieren\" means to spell out letter by letter. \"Repeat\" would be \"wiederholen\".","review_unit":0}
- Assessment for unit 0, item 4: {"explanation":"Inside a word, ß sounds like a sharp s. Its letter name is \"Eszett\" or \"scharfes S\".","review_unit":0}
- Assessment for unit 0, item 5: {"explanation":null,"review_unit":0}
- Assessment for unit 2, item 1: {"explanation":"\"Tschüss\" is the informal goodbye. \"Auf Wiedersehen\" is the formal one.","review_unit":1}
- Assessment for unit 2, item 2: {"explanation":"heißen: ich heiße, du heißt. Without a ß key you can type \"heisse\". \"Ich bin Lena.\" is also correct German, but this item asks for heißen.","review_unit":1,"correct_answer":{"accepted":["heiße","heisse"]}}
- Assessment for unit 2, item 3: {"explanation":"\"die Sprache\" is the language; the country is \"das Land\".","review_unit":2}
- Assessment for unit 2, item 4: {"explanation":"\"kommen aus\" + a place names where you come from. \"wohnen in\" says where you live.","review_unit":2}
- Assessment for unit 2, item 5: {"explanation":null,"review_unit":2}
- Assessment for unit 4, item 1: {"explanation":"\"Hallo\" is the informal hello; \"Tschüss\" means bye.","review_unit":1}
- Assessment for unit 4, item 2: {"explanation":"\"kommen aus\" = to come from. \"to live in\" is \"wohnen in\".","review_unit":2}
- Assessment for unit 4, item 3: {"explanation":"Age uses \"sein\": Ich bin zwanzig Jahre alt.","review_unit":3}
- Assessment for unit 4, item 4: {"explanation":"\"einen Kaffee\" -- the person wants a coffee.","review_unit":4}
- Assessment for unit 8, item 1: {"explanation":"\"Was kostet das?\" asks for the price.","review_unit":5}
- Assessment for unit 8, item 2: {"explanation":"\"aufstehen\" = to get up: Ich stehe um sieben Uhr auf.","review_unit":6}
- Assessment for unit 8, item 3: {"explanation":"\"abbiegen\" is separable: the prefix \"ab\" goes to the end, also in a command.","review_unit":7}
- Assessment for unit 8, item 4: {"explanation":"\"umsteigen\" means changing to another bus or train.","review_unit":8}
- Assessment for unit 12, item 1: {"explanation":"Feminine \"eine\" stays \"eine\" in the accusative; only masculine \"ein\" becomes \"einen\".","review_unit":9}
- Assessment for unit 12, item 2: {"explanation":"\"es gibt\" = there is / there are.","review_unit":10}
- Assessment for unit 12, item 3: {"explanation":"\"Haben Sie am Montag Zeit?\" is the direct match. \"Sind Sie am Montag frei?\" is also natural German, but it means \"Are you free on Monday?\".","review_unit":11}
- Assessment for unit 12, item 4: {"explanation":"\"Mein Kopf tut weh\" = my head hurts (Kopfschmerzen).","review_unit":12}
- Assessment for unit 15, item 1: {"explanation":"With \"von Beruf\", no article: Ich bin Lehrerin von Beruf.","review_unit":13}
- Assessment for unit 15, item 2: {"explanation":"\"Mit freundlichen Grüßen\" is the formal closing, written without a comma.","review_unit":14}
- Assessment for unit 15, item 3: {"explanation":"Verbs of movement such as \"gehen\" form the Perfekt with \"sein\": Ich bin gegangen.","review_unit":15}
- Assessment for unit 15, item 4: {"explanation":"\"studieren\" means studying at a university; \"lernen\" is used for learning a language or skill.","review_unit":13}
- Assessment for unit 16, item 1: {"explanation":"\"Wie komme ich zum Bahnhof?\" asks the way (zum = zu dem, der Bahnhof).","review_unit":7}
- Assessment for unit 16, item 2: {"explanation":"\"der Termin\" = the appointment.","review_unit":11}
- Assessment for unit 16, item 3: {"explanation":"Masculine \"Bruder\" after \"haben\": einen Bruder.","review_unit":9}
- Assessment for unit 16, item 4: {"explanation":"\"bin ... gegangen\" = helper verb + participle: Perfekt.","review_unit":15}
- Assessment for unit 16, item 5: {"explanation":"\"der Arzt\" = the doctor.","review_unit":12}
- Assessment for unit 17, item 1: {"explanation":"\"am liebsten\" = most of all / favourite.","review_unit":17}
- Assessment for unit 17, item 2: {"explanation":"\"gern\" (or \"gerne\") goes with the verb: Ich spiele gern Fußball.","review_unit":17,"prompt_en":"Complete: I like playing football. (use the small word that goes with the verb)"}
- Assessment for unit 17, item 3: {"explanation":"As a beginner rule: \"mögen\" + a noun, verb + \"gern\". (mögen + verb exists, mostly in negative sentences, but is less common.)","review_unit":17}
- Assessment week 16: title “Cumulative A1 Review: Units 1-17”, recommended_after_week 17. The "A1 Level Review: Units 1-16" title ignored Unit 17 and could read as an exam. Covers Unit 17 and listening now; the UI states it is not an official exam.
- New item week 16, sort 8: "Komplettiere: Ich schwimme ___. (gern)" 
- New item week 16, sort 9: "Hör zu. Wann fährt der Zug ab?"
