# Curriculum

## Hierarchy

```
Language (German) -> CEFR level (A1/A2/B1/B2) -> Course -> Module (one per unit) -> Lesson -> Exercise
                                                                              \-> curriculum_resources (links, not reproduced material)
```

A `course` is a specific run of a level's content (currently "A1 Foundations" -- the "-- 16-Week
Plan" suffix was dropped, see the dated section below, since `modules.week_number` is a plain
sequence/unit-order number, not a literal calendar week: this is self-paced and mastery-gated, not
deadline-gated); each `module` is one unit of that course. Module 1 has two independent lessons
(unrelated to the split below); modules 2-16 each hold exactly two mastery-gated lessons ("Part 1":
teach/guided-practice, "Part 2": independent practice/assessment -- see the dated section below for
why); module 17 is new content, also two lessons. A `module` having more than one `lesson` was
always schema-supported; it is now also what every module from week 2 onward actually uses.

Every `courses` / `modules` / `lessons` / `exercises` row has a `status`: `draft` (admin-only,
being written), `published` (fully usable now), or `planned` (visible in the roadmap as "coming
soon" but not yet usable -- modules/lessons only). See docs/SECURITY.md for how RLS enforces this
visibility split.

**Nothing in this app claims that completing this curriculum equals an official CEFR
certification.** It is original self-study/practice content, not an accredited course.

## The 17-unit A1 plan

Seeded in `supabase/seed.sql`. As of the comprehensive-overhaul brief's Phase 2 pass (2026-12-20),
all 16 weeks are fully authored (vocabulary, exercises across every skill type, and resource links)
and `published` -- the roadmap that used to dead-end after Week 6 is now navigable end to end. **A
later pass (also 2026-12-20, see the dated section near the end of this document) added a 17th
unit and split every week from 2 onward into two mastery-gated lessons each; the table below still
lists one topic/grammar-point row per unit, since that didn't change, but see that section for the
two-lesson structure, the competency/grammar-pattern framework layered on top, and the
assessment-taxonomy additions that came with it.**

| Week | Topic | Status | New grammar point |
|---|---|---|---|
| 1 | Greetings and introductions | published | sein/heißen, greetings by time of day |
| 2 | Countries and languages | published | kommen aus, sprechen |
| 3 | Numbers and personal information | published | numbers 0-9, haben for age |
| 4 | Food, drinks and ordering | published | möchten |
| 5 | Shopping and prices | published | prices, demonstratives |
| 6 | Daily routines and time | published | separable verbs, telling the time |
| 7 | Directions and city navigation | published | formal imperative, zum/zur |
| 8 | Public transportation | published | müssen + separable transport verbs |
| 9 | Family and social communication | published | possessive articles, haben + accusative |
| 10 | Housing and accommodation | published | es gibt, basic adjectives |
| 11 | Appointments | published | können/wollen |
| 12 | Everyday needs and health-related vocabulary | published | weh tun, reflexive sich fühlen |
| 13 | Education and professions | published | professions with no article, studieren vs. lernen |
| 14 | Employment communication | published | seit + time, formal letter structure |
| 15 | Past experiences | published | Perfekt tense (haben/sein + Partizip II) |
| 16 | Revision and assessment | published | sequencing connectors (zuerst/dann/danach/zuletzt), cumulative review |
| 17 | Free time, hobbies and preferences | published | gern/lieber/am liebsten, mögen |

Each published week's lesson includes 5-17 vocabulary entries (word, meaning, article/plural where
relevant, an example sentence) -- most weeks have 10-14; Week 3 has 17 (see the numbers-gap fix
below) and Week 16 (a grammar-free review week) has only the 5 new connector words, since its
purpose is recombining earlier vocabulary rather than teaching new words -- and 10-11 exercises
spanning, in order, a `teach` explanation, a `demonstrate` explanation, vocabulary (flashcard_set),
guided grammar practice (multiple_choice / fill_blank / sentence_order), independent reading and
listening comprehension, and a concluding writing and speaking prompt (each lesson's own
`assessment`-stage exercises) -- i.e. every module touches every skill named in the brief, not just
vocabulary, and follows the teach -> demonstrate -> guided practice -> independent practice ->
assessment progression end to end (see "Lesson pedagogy stages" below). Each week also links 1-2
curated external resources (DW Nicos Weg, Goethe-Institut, VHS-Lernportal, Easy German, or Netzwerk
neu -- official pages/chapter references only; nothing from these providers is copied into this
app). A general, lesson-independent resource section additionally covers all of those providers
plus LEO/PONS/DWDS dictionaries. Week 16 also adds a third, cumulative `assessments` row -- "A1
Level Review: Weeks 1-16" -- the first seeded `assessment_type = 'exam'` (previously documented as
"none seeded yet"), sampling grammar and vocabulary across the whole plan.

**Superseded, kept for history:** this paragraph used to say each week had exactly one ~35-40
minute lesson. A later pass (2026-12-20, see the dated section near the end of this document) split
every week from 2 onward into two shorter, mastery-gated lessons instead, closing most of the gap
to the original research brief's multi-session-per-week target (still short of its full
four-sessions/64-total-session figure, which would mean further splitting, not attempted here).
Still true and carried forward from the Week 1-6 audit below: **this curriculum has not been
reviewed by a qualified German teacher or native speaker** -- see the audit note below for what an
AI-assisted, non-native review can and cannot catch.

Extending any week to 2-4 lessons, or adding A2+, means writing new `modules`/`lessons`/`exercises`/
`vocabulary`/`curriculum_resources` rows following the schema below -- either by hand in
`supabase/seed.sql`-style SQL, or via Supabase Studio against a running instance, or through the
admin UI's course/module/lesson creation dialogs (`src/app/(app)/admin/page.js`) for structural
rows. There is currently no in-app authoring UI for exercise JSON content itself (see
docs/ROADMAP.md) -- that's added directly in Studio using the schema below.

**Deploying new curriculum content to a hosted project that already has users:** `seed.sql` is only
safe to re-run once per fresh database -- its own idempotency guard skips the whole block if the
course already exists. This is exactly the situation a hosted project seeded before any of this
curriculum work would be in, so the actual mechanism built for it is a standalone, additive,
idempotent migration function (`supabase/migrations/00041_curriculum_production_transition.sql`'s
`apply_curriculum_transition()`) rather than a one-off hand-written script -- see
docs/DEPLOYMENT.md's "Applying the curriculum transition to an existing (hosted) database" section
for the exact procedure and acceptance checks. It is deliberately not invoked anywhere in a
migration itself; running it against a live, already-seeded database with real learner data is a
separate, explicit, approval-gated step.

## Educational content audit (2026-12-19)

A line-by-line review of weeks 1-6's actual German content in `supabase/seed.sql` (grammar,
vocabulary, exercise answer keys, and progressive difficulty), performed as part of the
beta-readiness audit. **This review was done by the AI assistant, not a qualified German teacher
or native speaker -- it should still be read by one before a wider beta, per the item below.**

**One real inaccuracy found and fixed:** Week 1's fourth grammar exercise asked learners to fill
in "Wie ___ du?" using a form of "sein", with the accepted answer "bist". The resulting sentence,
"Wie bist du?", does not idiomatically mean "how are you" in German (it asks what someone is
*like*, i.e. about character/nature) -- the correct phrase for that, "Wie geht es dir?"/"Wie geht
es Ihnen?", is already taught correctly elsewhere in the same lesson (its sentence-order exercise
and reading dialogue). Teaching the two side by side without distinguishing them risked a learner
coming away believing "Wie bist du?" means "how are you". Fixed by changing the exercise to "Wie
___ dein Name?" (accepted: "ist") -- it keeps the same grammar point (conjugating "sein" with
"du"/"er/sie/es") but now produces a sentence that is both correct and already present as the
lesson's own vocabulary example for "der Name" ("Wie ist dein Name?"), and the explanation text now
explicitly calls out that "sein" + "du" is not how German asks "how are you".

**One overclaim found and corrected (2026-12-19, earlier pass):** Week 3's lesson description said
"Count from 0-100", but the seeded vocabulary only included four number words (null, eins, zehn,
zwanzig) -- the full teen/tens/compound number system (elf-neunzehn, dreißig-neunzig, compounds
like einundzwanzig) was never explicitly taught, only used unexplained inside the lesson's own
listening exercise and writing-prompt reference answer. At the time, the description was corrected
to "Learn core numbers for everyday use, and ask and give your age, phone number and address" to
match what was actually seeded, and teaching the full 0-100 system was deliberately deferred as
out of scope for that pass.

**That gap has since been closed for the content this lesson's own exercises actually need
(2026-12-19, later pass):** the listening exercise's transcript (`'Meine Telefonnummer ist null
eins sieben sechs...'`) and graded question ("Wie alt ist die Person?" -> "21") required
recognizing `sieben`, `sechs`, `zwei`, `drei`, `vier`, `fünf` (none previously taught) and the
compound `einundzwanzig` (also previously untaught) to answer correctly from the audio alone --
the only way a learner could have gotten that answer right was by already knowing German numbers
coming in, which defeats the point of a graded exercise. The writing prompt's reference answer
("Ich bin zweiundzwanzig Jahre alt") had the same problem for its own un-taught compound, though it
is self-assessed rather than auto-graded so the gap there was lower-stakes. Fixed by adding the
missing single digits (zwei through neun) and `einundzwanzig` as vocabulary entries in this
lesson, with `einundzwanzig`'s example sentence explicitly spelling out the
ones+"und"+tens pattern (the same pattern that produces zweiundzwanzig, dreiundzwanzig, etc.), so
the graded listening question is now answerable from content this lesson actually teaches. This
intentionally stops at what Week 3's *existing, already-published* exercises need, not a full
0-100 curriculum -- teaching the complete number system (elf-neunzehn, the full tens, and
systematic compound practice beyond this one worked example) remains a reasonable future addition,
out of scope for a fix framed as "where needed for existing exercises."

**Everything else checked and found correct:** every vocabulary entry's article and plural form;
every exercise's `correct_answer` against its `content` (multiple-choice option order, fill-blank
accepted forms, sentence-order target sentences, and every reading/listening comprehension
`answerIndex`); every writing/speaking prompt's reference answer and model dialogue for
grammaticality; and the Week 1-4 Checkpoint assessment's question bank and answer keys. No other
answer-key mismatches or ungrammatical model content were found.

**Progressive difficulty and four-skill coverage, confirmed by direct inspection:** each published
week builds concretely on the last (greetings -> personal info/numbers -> ordering -> shopping ->
daily routine, the last of which introduces separable-verb word order, a step up in grammatical
complexity). Every week's lesson has at least one exercise in each of reading, listening, writing
and speaking, plus vocabulary and grammar sub-skills, matching skill_focus; weeks 4-6 additionally
add a second, less-scaffolded "independent" speaking exercise, a deliberate reduction in scaffolding
as weeks progress.

**Beginner suitability:** vocabulary and grammar points (sein, regular/stem-changing present tense,
möchten, separable verbs) are standard A1 material and introduced in a reasonable order; no B1+
vocabulary or grammar leaked into weeks 1-6.

**Resource links checked (2026-12-19), to the extent an automated fetch could reach each site:**
`vhs-lernportal.de`, the Easy German YouTube channel, `klett-sprachen.de/netzwerk-neu`,
`en.pons.com`, and `dwds.de` were all fetched successfully and match their stated descriptions.
`learngerman.dw.com` (DW Nicos Weg), both `goethe.de` URLs, and `dict.leo.org` (LEO) could not be
automatically fetched (blocked the automated request, likely routine bot-blocking on large
institutional sites rather than broken links) -- these are well-known, long-standing official
resources, but a human should still open them once before a wider beta to confirm they still point
to the intended page.

**Recommendation:** have a qualified German teacher or native speaker review weeks 1-6 before
opening the beta beyond the people already involved in building it, specifically to catch anything
a non-native, AI-assisted review would miss (register/formality nuances, regional variation,
naturalness of the model dialogues).

## Educational content audit: weeks 7-16 (2026-12-20)

Weeks 7-16 were authored in this pass to close the most severe completeness gap in the curriculum
-- a learner could not progress past Week 6 at all. Each week follows the same structure and depth
as weeks 1-6 (grammar `teach`/`demonstrate` explanations, a `flashcard_set`, three `guided_practice`
exercises, two `independent_practice` comprehension exercises, and a concluding `writing_prompt`/
`speaking_prompt`), introduces one clear new grammar point building on what came before (formal
imperative -> modals müssen/können/wollen -> possessives -> es gibt -> reflexive verbs -> no-article
professions -> seit + formal register -> the Perfekt tense -> cumulative review), and was checked
the same way weeks 1-6 were: **by the AI assistant, not a qualified German teacher or native
speaker** -- the same recommendation below applies to this content too, and more so, since it has
had no review pass at all yet beyond this one.

**One real bug found and fixed before this content ever reached a test or a learner:** every new
vocabulary row for weeks 7-14 set the `article` column explicitly (e.g. `article: 'die'`) *as well
as* keeping the article inside `german_word` itself (e.g. `'die Straße'`) -- but
`src/app/(app)/vocabulary/page.js` and `src/app/(app)/practice/page.js` both render
`{article} {german_word}`, and the established convention from weeks 1-6 (confirmed by rereading
their actual seed rows) is to always leave `article` `null` and put the article inside
`german_word` directly. Left as originally written, every one of these ~40 new words would have
displayed doubled, e.g. "die die Straße". Found by rereading the UI's rendering code against the
data being written, before running any test against it; fixed by setting `article` back to `null`
across every affected row. Verified afterward with a direct query against the reset local database
confirming zero vocabulary rows (out of 183 total) have a non-null `article`.

**Checked and found correct:** every new grammar explanation's rule statement against standard A1
German grammar (formal imperative + separable-verb placement, müssen/können/wollen conjugation and
verb-final word order, possessive article agreement and haben+accusative, es gibt, weh
tun/reflexive sich fühlen, profession phrasing with no article, seit + dative duration, and Perfekt
formation with the haben/sein split and ge-...-t/en participle patterns); every new exercise's
`correct_answer` against its `content` (multiple-choice option order, fill-blank accepted forms,
sentence-order target sentences, and every reading/listening `answerIndex`) by direct re-reading;
and every new reading/listening comprehension question against what that lesson's own content
actually teaches, following the Week 3 lesson documented above (no graded question should require
vocabulary a learner was never taught to get the right answer).

**Recommendation, same as above and not yet acted on:** have a qualified German teacher or native
speaker review weeks 7-16 (ideally alongside weeks 1-6) before relying on this content with real
beginners beyond those already involved in building it.

## Lesson pedagogy stages

Hosted-beta finding: a lesson used to be a flat list of graded exercises, with nothing that taught
a rule or showed it working before a learner had to apply it. Every `exercises` row now also has a
`stage`, so a lesson's own exercise list reads as one progression:

| `stage` | Purpose | Typical `type`(s) |
|---|---|---|
| `teach` | Introduces a grammar point or vocabulary set in plain English, before any German is tested. | `explanation`, `flashcard_set` |
| `demonstrate` | A worked example showing the teach content used correctly in context. | `explanation` |
| `guided_practice` | Single-answer practice with a hint or limited options. | `multiple_choice`, `fill_blank`, `sentence_order` |
| `independent_practice` | Practice without a hint, closer to real comprehension. | `reading_comprehension`, `listening_comprehension` |
| `assessment` | This lesson's own concluding check -- distinct from the separate, cross-lesson `assessments` table below. | `writing_prompt`, `speaking_prompt` |

Every published week's lesson follows exactly this order (see the 10-11-exercise count above).
This `stage` is purely about one lesson's internal structure; it has no bearing on the separate
practice/checkpoint/exam taxonomy that the `assessments` table uses (see below) for cross-lesson
assessments.

## Exercise content schema

`exercises` has two JSONB columns, `content` and `correct_answer`, plus a `prompt_en` text column
(see "English instructional framing" below). Shape depends on `type`:

| `type` | `content` | `correct_answer` |
|---|---|---|
| `explanation` | `{ body, examples: [{ de, en }] }` (teach) or `{ worked_example, notes: [...] }` (demonstrate) | `null` (not gradable) |
| `multiple_choice` | `{ question, options: [...] }` | `{ index }` |
| `fill_blank` | `{ sentence, hint }` | `{ accepted: [...] }` (case-insensitive match against any) |
| `sentence_order` | `{ words: [...] }` (shuffled for display) | `{ sentence }` (correct order, space-joined) |
| `reading_comprehension` | `{ passage, questions: [{ q, options: [...], answerIndex }] }` | `null` |
| `listening_comprehension` | `{ transcript, questions: [{ q, options: [...], answerIndex }] }` | `null` |
| `writing_prompt` | `{ instructions, referenceAnswer, rubric: [...] }` | `null` (self-assessed via `rubric`, see below) |
| `speaking_prompt` | `{ instructions, modelDialogue, modelDialogueEn?, rubric: [...] }` | `null` (self- or partner-assessed via `rubric`) |
| `flashcard_set` | `{ vocabulary_ids: [...] }` | `null` |

`correct_answer` is `null` wherever a prompt has no single objectively-correct response (writing,
speaking, `explanation`, and the comprehension types, which are graded by the learner checking
their own answers against the rubric/transcript rather than auto-graded). See `src/lib/grading.js`
for exactly how each type is graded, and docs/SECURITY.md for the accepted limitation that this
grading runs client-side (the server-side mastery RPC does not trust this client-side score --
see "Mastery system" below).

### English instructional framing (`prompt_en`)

Hosted-beta finding: every exercise's `prompt` is German, which is correct for the material being
tested but unworkable as the *instruction wrapped around it* for a complete beginner who hasn't yet
learned enough German to understand what's being asked. `exercises.prompt_en` (added in
`00026_exercise_prompt_en.sql`, mirrored in `supabase/seed.sql`) carries an English paraphrase of
the instruction only -- e.g. `prompt`: `Wie sagt man "Hello" (informal) auf Deutsch?`, `prompt_en`:
`How do you say "Hello" (informal) in German?`. The German target content being tested (options,
sentences, passages, audio transcripts, nested comprehension sub-questions) is never translated,
only the framing around it, exactly like the existing `assessment_questions.prompt_en` pattern (see
"Assessment taxonomy" below), now extended onto `exercises` itself.

`src/components/exercises/exercise-runner.jsx`'s `Prompt` component shows `prompt_en` as the
primary (bold) text with the original German `prompt` smaller underneath whenever
`showEnglish=true` (from `profiles.preferred_explanation_language !== 'de'`), and only `prompt` when
a learner has set that preference to German -- the same toggle `assessments/page.js` already used.
`reading_comprehension`/`listening_comprehension` only get this treatment at the outer
exercise-level instruction: their nested `questions[].q` and `options` are deliberately left
German-only, since those stages are `independent_practice`, not `teach`/`guided_practice` --
translating the sub-questions themselves would hand a beginner the answer to what's meant to be an
independent comprehension check.

Roleplay `speaking_prompt` exercises also got a parallel `content.modelDialogueEn` field (added in
`00028_roleplay_dialogue_translations.sql`) -- an English translation of the German
`content.modelDialogue`, shown behind a "Show English translation" toggle rather than inline, so
the German model dialogue stays the primary thing a learner reads.

### German special-character keyboard

`src/components/exercises/german-char-keys.jsx` (`<GermanCharKeys targetRef value onInsert />`) is
a small reusable row of ä/ö/ü/ß/Ä/Ö/Ü/ẞ buttons, wired into every exercise-runner field a learner
types German into (`FillBlank`, `WritingPrompt`) and into the vocabulary page's "add your own word"
dialog. It inserts at the field's current cursor position, or replaces the current selection, via
`targetRef.current.selectionStart/selectionEnd`; `onMouseDown` calls `preventDefault()` so clicking
a character button never steals focus away from the field first. The buttons are plain, tabbable
`<button>`s, so keyboard and touch both work the same as a mouse click -- no custom key handling to
maintain. See `tests/unit/german-char-keys.test.js`.

**Deliberately not implemented:** a blanket ASCII-substitution rule in `grading.js` that would
auto-accept `ue`/`oe`/`ae`/`ss` for `ü`/`ö`/`ä`/`ß` across every fill-blank exercise. That would risk
conflating two genuinely different German words that happen to share an ASCII-substituted spelling.
Instead, where a specific exercise's intended answer has a legitimate keyboard-substitution
alternative worth accepting, that alternative is added directly to *that exercise's own*
`correct_answer.accepted` array (`00029_fill_blank_alternate_spellings.sql`; currently Week 1's
"heiße" also accepts "heisse", and Week 4's "möchte" also accepts "moechte") -- an
exercise-by-exercise decision, not a grading-engine-wide normalization.

## Grading, self/partner assessment, and the mastery system

### Grading methods

Every `gradeExercise()` result (`src/lib/grading.js`) now includes an `assessmentMethod`, recorded
on the resulting `exercise_attempts.graded_by` column (`00027_exercise_attempt_grading_metadata.sql`):

| `assessmentMethod` | Meaning | Exercise types |
|---|---|---|
| `auto` | Objectively, automatically graded against `correct_answer`. | `multiple_choice`, `fill_blank`, `sentence_order`, `reading_comprehension`, `listening_comprehension` |
| `self` | The learner checked their own work against a rubric or reference answer/model dialogue. Never shown as a validated automated grade. | `writing_prompt`, `speaking_prompt` (rehearsed alone) |
| `partner` | A roleplay partner gave the rubric feedback instead of the learner grading themselves. Stored privately in the learner's own `exercise_attempts.response` (same owner-only RLS as every other attempt -- no new table). | `speaking_prompt` (practiced with a partner) |
| `completion` | Not gradable at all -- recorded only to track that the activity was done. | `flashcard_set`, `explanation` |

`writing_prompt`/`speaking_prompt` no longer use an arbitrary 1-5 self-score button. Instead, each
exercise defines `content.rubric: [...]` (concrete, specific criteria, e.g. `"Uses \"heißen\" or
\"sein\" correctly"`), and the learner (or partner) checks off which were met;
`scoreRubricAssessment()` derives a score as `(criteria met / total criteria) * maxScore`, or `null`
if no rubric/assessment was given at all (vs. a real `0` if the rubric existed but nothing was
checked). `multiple_choice`'s own "correct answer" feedback, which could previously render blank
(the old fallback chain had no case for `multiple_choice`'s `{ index }` shape), is now produced by
`correctAnswerText()`, which looks the option text up from `content.options[correct_answer.index]`.

### Partner roleplay

`speaking_prompt` exercises whose `modelDialogue` has more than one named speaker (parsed from its
own `"Name: ..."` lines -- no separate role-name field needed) offer a learner the choice between "I
rehearsed this alone" and "I practiced this with a partner" before revealing the rubric checklist;
this choice is what sets the resulting attempt's `assessmentMethod` to `self` vs. `partner`. A
single-speaker `speaking_prompt` (a monologue, e.g. a self-introduction) only offers the solo option.

### Mastery system

Hosted-beta finding: lesson completion used to be whatever the client asserted -- a learner's
browser could call `markLessonProgress` with `status: 'completed'` and any `score` it liked, with
nothing server-side recomputing or validating either. `00030_lesson_mastery_system.sql` replaces
this with a server-authorized `complete_lesson(p_lesson_id uuid)` SECURITY DEFINER RPC, the *only*
path by which `lesson_progress.status` can become `'completed'` (a `BEFORE INSERT OR UPDATE` trigger
on `lesson_progress`, `block_direct_lesson_completion`, rejects any client-attempted write of
`status = 'completed'` outside that RPC's own transaction).

`complete_lesson()` recomputes everything itself from the caller's own `exercise_attempts`, never
trusting a client-supplied score:

- **Required activities**: every `published` exercise in the lesson except `type = 'explanation'`
  (non-gradable teach-stage content). `required_completed` counts how many of those have at least
  one attempt.
- **Objective score**: computed only from auto-graded types -- i.e. excluding `explanation`,
  `writing_prompt`, `speaking_prompt` and `flashcard_set` -- using each exercise's *latest* attempt
  (so a retried, previously-wrong answer can be corrected). `objective_score` is
  `earned / total * 100`, or treated as 100% if there are no objective exercises in the lesson at
  all.
- **Mastery**: `is_mastered = (required_completed >= required_total) AND (objective_score >=
  lessons.mastery_threshold * 100)`. `lessons.mastery_threshold` (default `0.800`, i.e. 80%) is a
  per-lesson column, not a hardcoded constant, so a future curriculum requirement (a different pass
  mark for a specific lesson) needs only a data change, not a code change.
- **Retries never lose history**: `ON CONFLICT (user_id, lesson_id) DO UPDATE` keeps
  `completed_at = coalesce(existing.completed_at, excluded.completed_at)`, so refreshing, resuming,
  or retrying a lesson never moves its original completion timestamp forward. `exercise_attempts`
  rows themselves are never deleted or overwritten -- every attempt (including a retry's) is its own
  row, full history preserved; `complete_lesson()` just reads the latest one per exercise.

`lesson_progress` gained `objective_score`, `required_total`, `required_completed`, and
`is_mastered` columns to expose this without the client recomputing it. Writing/speaking activities
count toward `required_completed` (completing the activity matters) but never toward
`objective_score` (they're self/partner-assessed, not objectively gradable) -- the lesson-results
view shows their completion separately, explicitly labeled "not counted toward mastery %".

The client-side `markLessonProgress` call is gone; `markLessonInProgress` (client-writable, can only
ever set `status: 'in_progress'`, and is skipped entirely once a lesson is already `'completed'` --
so merely reopening a finished lesson never resets it) and `completeLesson` (wraps the RPC) replace
it in `src/lib/queries/curriculum.js`.

### Lesson completion flow

The old toast-only "lesson complete!" notification is replaced by a dedicated results view
(`LessonResults` in `src/app/(app)/learn/page.js`): mastery badge, objective score percentage,
required-activity count, a per-skill breakdown, unresolved mistakes for this lesson, a
writing/speaking completion summary, and Retry / Review mistakes / Next lesson-or-dashboard actions.
Critically, this view is only shown *after* `completeLesson()`'s RPC call and a follow-up
`getLessonResults()` read have both resolved successfully -- never optimistically on submit -- so a
learner is never told "you passed" before that result actually exists in the database. If the RPC
call fails (e.g. a dropped connection), an explicit retryable error state is shown instead of a
false-positive success toast.

See `tests/integration/lesson-mastery.test.js` (79%/80%/100% outcomes, retry/refresh preserving
`completed_at`, a rejected direct client write, a nonexistent-lesson RPC error) and
`tests/e2e/lesson-completion.spec.js` (the full UI flow: results view instead of a toast, surviving
a hard reload without resetting to in_progress, and a working retry).

## Assessment taxonomy and explanation language

The separate `assessments` table (cross-lesson quizzes, distinct from a lesson's own exercises
above) has an `assessment_type`: `practice` (low-stakes, recommended right after the material it
covers), `checkpoint` (the default; covers several weeks together), or `exam` (formal, covers a
full level -- the first one, "A1 Level Review: Weeks 1-16", was seeded alongside Week 16; see the
dated section near the end of this document for the checkpoint/practice assessments added
alongside Week 17). `recommended_after_week` is a display-only hint shown as a
"Recommended after Week N" badge in `src/app/(app)/assessments/page.js` -- per the brief's
"recommend ... and show prerequisites" wording, it is **not** an access gate; every published
assessment stays reachable regardless of a learner's progress.

`assessment_questions.prompt_en` carries an English-phrased version of the question's *framing*
(e.g. "What does 'kommen aus' mean?") alongside the German-phrased `prompt`
("Was bedeutet 'kommen aus'?"). The German vocabulary, options and tasks being tested are never
translated -- only the instruction wrapped around them. The UI shows `prompt_en` (with `prompt`
underneath, smaller) whenever `profiles.preferred_explanation_language !== 'de'`; a learner who set
that preference to German sees only the original `prompt`. Bangla was considered and dropped
(`profiles.preferred_explanation_language` only accepts `'en'`/`'de'`) -- see docs/LEARNING_GUIDE.md.

## Spaced repetition (vocabulary review)

`src/lib/srs.js` implements a documented SM-2 variant (chosen over implementing full FSRS from
scratch, which would need far more review-history data than a brand-new app has, to actually
calibrate well) with four ratings: Again, Hard, Good, Easy.

- **Again**: resets the card's interval to 1 day and its repetition count to 0.
- **Hard / Good / Easy**: interval grows multiplicatively by the card's ease factor (Hard shrinks
  the ease factor slightly, Easy grows it), with the very first two successful reviews fixed at
  1 day then 6 days, matching classic SM-2.
- The ease factor has a floor of 1.3 so a card already judged "Hard" repeatedly cannot have its
  interval shrink below a minimally useful spacing.

Every rating writes a `flashcard_reviews` row (full history, never deleted) and updates the
`flashcards` row's `due_at`/`ease_factor`/`interval_days`/`repetitions` so the next due date is
computed, not guessed. `src/app/(app)/practice/page.js` queries cards where `due_at <= now()`
only, owner-scoped via RLS. Unit tests for the scheduler live in `tests/unit/srs.test.js` (7
tests: reset-on-again, the 1-day-then-6-day progression, ease-factor growth, the 1.3 floor,
Easy > Good > Hard interval ordering, and rejecting an unknown rating).

A grammar pattern (below) also rides this same queue once first encountered, and so does a
competency once it reaches `demonstrated`/`verified` -- see the next section.

## Competency framework, grammar-pattern retention, and the two-lesson week structure (2026-12-20)

Several passes this date substantially extended the architecture this document otherwise describes
as of 2026-12-19/earlier on 2026-12-20. Summarized here rather than woven into every section
above, to keep this a reasonably faithful account of what actually changed and when:

- **Competencies** (`competencies`, `00035_competency_framework.sql`): 27 A1 "can-do" statements
  (e.g. "can introduce themselves using sein/heißen"), each tagged to the exercises that teach,
  practice, or test it (`exercise_competencies`). A learner's standing on each is tracked in
  `competency_progress` (`not_started` -> `practiced` -> `demonstrated` -> `verified`), driven by
  `sync_objective_evidence()`/`record_self_assessment()` RPCs rather than client-asserted status.
  `competency_prerequisites` (21 rows) encodes which competencies build on which; the planner
  (`src/lib/planner.js`) uses this, not just raw lesson completion, to decide a lesson is already
  effectively covered -- see that file's own doc comments for exactly what counts as "genuinely
  established."
- **Grammar patterns** (`grammar_patterns`, `exercise_grammar_patterns`, `00040_grammar_patterns.sql`):
  16 named structural rules (e.g. separable verbs, the Perfekt tense), each tagged to the exercises
  that test it. The first time a learner encounters a tagged exercise, that pattern enters the SM-2
  flashcard queue (`scheduleGrammarPatternReview`, `src/lib/queries/grammar.js`) regardless of
  whether the attempt was correct. An unresolved mistake against a tagged exercise counts toward
  that pattern's "weak pattern" aggregate (`getWeakGrammarPatterns`); once a pattern recurs (2+
  unresolved mistakes), it's surfaced both on the Progress page (full list) and the dashboard (top
  3, with a direct link into the already-prioritized review queue) -- see
  `src/lib/queries/dashboard.js` and `src/app/(app)/practice/page.js`.
- **Two-lesson weeks:** every module from week 2 through 17 (16 modules) now holds two lessons
  instead of one, split at the existing teach/apply seam -- "Part 1" (grammar explanation, worked
  example, vocabulary, guided drills) and "Part 2" (reading/listening comprehension, writing,
  speaking) -- rather than one 35-40 minute lesson. Week 1's two lessons predate this and are
  topically independent, not a Part 1/Part 2 split. `lesson_progress`/`vocabulary.lesson_id` for
  each week's original lesson row stayed attached to its new Part 1 (same row id, fields updated in
  place); only the later exercises (by `sort_order`) were repointed to the new Part 2 lesson, so no
  exercise/vocabulary content was duplicated or rewritten, only re-split.
- **Week 17** ("Free time, hobbies and preferences" -- gern/lieber/am liebsten vs. mögen): wholly
  new content, not a split of pre-existing material, added as a two-lesson module following the
  same Part 1/Part 2 shape as weeks 2-16.
- **New assessments:** four more standalone `assessments` rows -- three `checkpoint`s (Units 5-8,
  9-12, 13-15) and one `practice` assessment (Unit 17) -- closing the gap where weeks 5-15 and 17
  had competency coverage but no assessment independent of the lesson that taught it (every A1
  competency is now genuinely taught, practiced, *and* independently assessed, not just the first
  and last few weeks).
- **Production deployment:** all of the above landed only in `supabase/seed.sql`, which a fresh
  `npx supabase db reset` runs but the hosted project's automatic deploy pipeline never invokes
  (migrations only). `supabase/migrations/00041_curriculum_production_transition.sql` is the
  idempotent, additive migration function that brings an already-seeded hosted database with real
  learner data up to this state without touching any learner-owned row -- see docs/DEPLOYMENT.md's
  dedicated section for the procedure, and docs/SECURITY.md for how it was verified.

**Not yet done, carried forward honestly:** none of this new content (competencies, grammar
patterns, Week 17, or the four new assessments) has been reviewed by a qualified German teacher or
native speaker, same caveat as weeks 1-16 above.
