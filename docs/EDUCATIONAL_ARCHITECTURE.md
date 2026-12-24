# Educational Architecture (A1)

**23 December 2026 release status:** current curriculum counts, verification results and
deployment instructions are in [the current release procedure](./RELEASE_READINESS_2026-12-23.md). Dated counts and transition
rehearsals below are historical; 00041/00044 are not the current recovery entry point.


## Status and how to read this document

This is the pedagogical source of truth for DeutschTogether's A1 program, written **before** any
corresponding schema or content change, per the explicit instruction that produced it: design the
ideal educational system first, from established research, and only then determine what the
software must do to support it. It **supersedes** the planning assumptions in the earlier
`docs/CURRICULUM.md` -- the 16-calendar-week structure, "one lesson per week," the 80% global
mastery threshold, and the 183-vocabulary/~160-exercise counts recorded there were planning
artifacts of an earlier pass, not pedagogical requirements. They are not preserved here merely
because they already exist in the database.

`docs/CURRICULUM.md` will be rewritten once the architecture below has concrete schema and content
consequences (see "Implementation roadmap" at the end); until then, treat this document as
authoritative over it wherever the two disagree. Existing weeks 1-16 content is a **reusable
asset to be re-evaluated against the competency map below**, not a scaffold the new design must
fit inside -- some of it will be retagged and kept, some rewritten, some supplemented with content
that does not exist yet.

## 1. Theoretical foundation

The design below is not invented from scratch; it applies a small set of well-established
second-language-acquisition (SLA) and language-teaching principles consistently, rather than
picking one framework for vocabulary and a different one for grammar. Each principle below names
the concrete design decision it drives, later in this document.

- **CEFR's action-oriented approach.** The Common European Framework of Reference for Languages
  treats a learner as a "social agent" who accomplishes real tasks, and defines level A1 through
  concrete **can-do statements** across five modes of communication (listening, reading, spoken
  interaction, spoken production, writing), not through a vocabulary list or a grammar syllabus.
  *Drives:* Section 2 below replaces "16 topics" with a can-do competency map as the curriculum's
  actual backbone; topics become the vehicle for reaching a competency, not the goal itself.
- **Communicative competence (Canale & Swain, extended in the CEFR).** Real competence in a
  language has four components: grammatical (vocabulary/grammar), sociolinguistic (register,
  formality, social appropriateness -- already partly present via this app's du/Sie distinction),
  discourse (connecting sentences into coherent text), and strategic (coping with a
  communication breakdown, e.g. asking someone to repeat or rephrase). *Drives:* discourse
  connectors and basic repair/clarification phrases ("Wie bitte?", "Können Sie das wiederholen?",
  "Ich verstehe nicht") become explicit, assessed competencies, not incidental vocabulary.
- **Krashen's Input Hypothesis and the acquisition/learning distinction.** Comprehensible input
  slightly above a learner's current level ("i+1") drives acquisition; explicit rule explanation
  ("learning") supports but does not replace it. *Drives:* every grammar point is first met inside
  a short, comprehensible text/dialogue (as this app's "demonstrate" stage already does), with the
  explicit rule statement treated as a support for noticing, not the primary teaching event -- see
  Section 4's inductive-then-explicit sequencing.
- **Swain's Output Hypothesis.** Producing language (speaking/writing) forces a learner to notice
  gaps between what they can understand and what they can actually produce, driving acquisition in
  a way comprehension alone does not. *Drives:* every competency that is meant to be *produced*
  (not just recognized) must have a genuine production task, not only a multiple-choice check of
  comprehension.
- **Long's Interaction Hypothesis.** Negotiating meaning with another person -- clarifying,
  confirming, repairing misunderstandings -- accelerates acquisition beyond solo practice. *Drives:*
  Section 8 makes partner practice a first-class, structurally different activity (information-gap
  and jigsaw tasks where each partner holds different information and must talk to complete a
  task), not a same-prompt "I did this with a partner instead of alone" checkbox on an otherwise
  solo exercise, which is all that exists in the app today.
- **Vygotsky's Zone of Proximal Development and scaffolding.** A learner achieves more with
  structured support than alone, and that support should be withdrawn gradually, not all at once.
  *Drives:* Section 5's four-stage scaffolding continuum (controlled -> guided -> structured
  communicative -> free communicative) for every skill, not just grammar.
- **Skill Acquisition Theory (DeKeyser) -- declarative knowledge -> proceduralization ->
  automatization.** Knowing a rule, being able to apply it under controlled conditions, and being
  able to use it fluently under real communicative pressure are three different, sequential
  abilities, each needing its own practice, not one exercise each. *Drives:* a single grammar
  point needs practice at multiple points in time and multiple levels of difficulty, not one
  "guided practice" exercise treated as sufficient.
- **The Ebbinghaus forgetting curve and spaced repetition.** Memory decays predictably without
  review, and review spaced at increasing intervals is far more efficient than massed repetition.
  This app already implements SM-2 (`src/lib/srs.js`) for vocabulary flashcards. *Drives:* Section
  7 extends the same spaced-review logic conceptually to grammar patterns and fixed phrases, not
  only single-word flashcards.
- **Interleaving and retrieval practice (Rohrer & Taylor; Roediger & Karpicke).** Mixing topics
  during review, and being made to actively retrieve an answer rather than re-read it, both
  produce much stronger long-term retention than blocked, re-exposure-only review. *Drives:*
  periodic mixed-topic review sessions pulling from several earlier competencies at once (not one
  single revision week at the very end, as currently designed), and a bias toward
  retrieval-requiring exercise types over passive re-reading.
- **Task-Based Language Teaching (Ellis; Willis & Willis).** A unit of learning is most motivating
  and most transferable when it builds toward a genuine communicative task with a real outcome
  (book a table, understand a timetable, write a message a real person could receive), not only a
  graded quiz. *Drives:* every competency cluster ends in a task with an authentic goal, which the
  existing writing/speaking "assessment"-stage prompts already gesture at but should be designed
  for deliberately, not as an afterthought.
- **Formative assessment research (Black & Wiliam).** Frequent, low-stakes, actionable feedback
  drives more learning than infrequent high-stakes tests, and a single score hides exactly which
  underlying skill failed. *Drives:* Section 6 replaces "one lesson score -> one mastery boolean"
  with competency-level evidence gathered from multiple, varied exercises over time.

None of this is exotic or experimental; it is the same body of theory that underlies most
reputable commercial A1 coursebooks (the CEFR-aligned *Netzwerk neu*, *Menschen*, and *Schritte
international Neu* series among them) and modern app-based language platforms. The goal here is to
apply it **consistently** across every skill and surface, rather than having some corners of the
app follow it (the existing teach/demonstrate/guided/independent staging, the SM-2 flashcard
scheduler) while others do not (a single percentage-based mastery gate, vocabulary taught as
isolated word lists in places, partner practice as an identical-task toggle).

## 2. What learners should learn: the A1 competency map

CEFR A1's global descriptor: *"Can understand and use familiar everyday expressions and very basic
phrases aimed at the satisfaction of needs of a concrete type. Can introduce him/herself and others
and can ask and answer questions about personal details such as where he/she lives, people he/she
knows and things he/she has. Can interact in a simple way provided the other person talks slowly
and clearly and is prepared to help."*

Below this sits a set of concrete can-do statements across five communication modes. These -- not
"16 weekly topics" -- are the curriculum's actual units of progress; a learner's record of
competence should ultimately be expressed as *which of these they can do*, not only *which week
they reached*.

**Listening (L).** L1 understand very simple instructions and questions when spoken slowly and
clearly (names, numbers, times, places). L2 understand basic numbers, prices, dates and times
stated aloud. L3 follow short, simple spoken directions. L4 understand the gist of a short, simple
spoken exchange on a familiar topic (greetings, shopping, ordering, transport, appointments).

**Reading (R).** R1 understand familiar names, words and very simple sentences, e.g. on notices,
signs, menus and timetables. R2 understand short, simple personal messages (a text message, a
short email, a postcard). R3 pick out specific information (a time, a price, a place) from a short
practical text. R4 follow short, simple written instructions or directions (e.g. to go from X to
Y, or for using a device, a simple recipe, or a safety/dosage notice) -- CEFR's "Reading
Instructions" scale, distinct from R1/R3: it is about acting correctly on a sequence of written
steps, not just locating a fact.

**Spoken interaction (SI).** SI1 introduce self and others; greet and take leave appropriately for
formality. SI2 ask and answer simple personal questions (name, origin, age, where one lives,
family, job). SI3 make simple purchases and requests, including asking the price and handling
money/quantities. SI4 ask for and understand simple directions. SI5 make, confirm or change a
simple appointment. SI6 handle a simple transactional exchange in a shop, café, pharmacy, or on
public transport. SI7 use basic repair strategies when communication breaks down ("Wie bitte?",
"Können Sie das bitte wiederholen?", "Ich verstehe das nicht", "Können Sie das buchstabieren?").
SI8 use the correct formality register (du/Sie) for the social situation. SI9 express and ask
about likes and dislikes (food, sports, free-time activities) in a short informal exchange --
CEFR's "Informal discussion" scale ("can exchange likes and dislikes for sports, foods, etc.,
using a limited repertoire of expressions"); this is ordinary, frequent social small talk that the
original list omitted entirely.

**Spoken production (SP).** SP1 describe where one lives and one's home in a few simple sentences.
SP2 describe people one knows (family, friends) in simple terms. SP3 describe one's daily routine.
SP4 talk about one's job, studies, or field, in simple terms. SP5 talk about a simple past event or
experience using basic past-tense forms. SP6 describe how one feels and simple health needs.

**Writing (W).** W1 fill in a form with personal details. W2 write a short, simple personal message
(e.g. introducing oneself, a short note). W3 write a short, simple formal message (e.g. requesting
an appointment, a brief job application) using correct opening/closing conventions. W4 write a few
connected sentences about a routine, a person, or a past event, using at least one connector.

This list (27 items: L1-4, R1-4, SI1-9, SP1-6, W1-4) is deliberately the unit of tracked progress.
Grammar points, vocabulary sets and the existing thematic topics (greetings, family, housing,
transport, health, work, past experiences...) remain in the design -- they are *how* a competency
gets taught, and most of them already map cleanly onto one or more of the items above -- but they
stop being the top-level organizing structure. A dedicated syllabus table mapping every one of
these competencies to the specific grammar, vocabulary and content needed to reach it is the next
concrete planning artifact (see "Implementation roadmap"), produced once this architecture is
agreed, not invented ad hoc while writing database rows.

### 2a. Competency count audit (2026-12-20)

This document originally stated "28 items" while actually enumerating 25 (L1-4, R1-3, SI1-8,
SP1-6, W1-4 = 4+3+8+6+4). That was a plain arithmetic error at authoring time, not a deliberate
placeholder -- raised directly, it was worth checking properly rather than silently correcting the
number down to 25 or padding the list back up to 28 for its own sake.

The check: re-derive the list from the CEFR Companion Volume's actual illustrative descriptor
scales rather than from memory of the summary above. Verified directly (quoted from the CEFR
Descriptor Scheme, fetched and read in full for the oral scales) and cross-checked against two
independent secondary sources for the reading/writing scales (the official Council of Europe PDF
itself returned HTTP 403 to automated fetches, so reading/writing wording below is corroborated,
not verbatim-quoted from the primary source -- flagged honestly rather than presented as a direct
quote):

- **Two genuine gaps found and added**: **R4** (CEFR's "Reading Instructions" scale -- "can follow
  short, simple written directions, e.g. to go from X to Y" -- distinct from Reading for
  Orientation/R1 and R3) and **SI9** (CEFR's "Informal discussion (with friends)" scale at A1 --
  verified verbatim: *"Can exchange likes and dislikes for sports, foods, etc., using a limited
  repertoire of expressions"* -- ordinary social small talk, entirely absent from the original 25).
  These are not padding to hit a round number; they were found by checking actual CEFR scale
  coverage, and would have been added whether the running total needed two more or not.
- **Scales deliberately left out, with reasons, not just omitted silently**: CEFR's "Using
  Telecommunications" and "Formal Discussion (Meetings)" scales have no A1 descriptor at all
  (first appear at A2) and so cannot be A1 competencies. "Addressing Audiences" (A1: deliver a
  short rehearsed statement, e.g. a toast or formal introduction) and "Sustained Monologue: Giving
  Information" (A1, verified verbatim: "can name an object and indicate its shape and colour while
  showing it to others") exist at A1 but describe a narrow, low-frequency skill (public
  toasts/introductions; holding up a physical object) that does not fit this app's text/audio
  medium or its learners' most likely real needs, so they were not added as standalone tracked
  competencies -- naming an object's colour is already incidentally covered inside SP1/SP2's
  descriptive vocabulary rather than tracked as its own line. "Understanding Conversation Between
  Other People" (overhearing a third party, e.g. on a guided tour) and "Understanding Audio Media"
  were judged to be adequately subsumed by L4 rather than needing their own line, since this app's
  audio content is always either direct address or a short recording, not literal eavesdropping.
- **Corrected total: 27**, not 28 and not the originally-enumerated 25. The number itself is not
  the point -- per the standing instruction governing this whole redesign, it is reported here only
  because accuracy was asked for directly, not as a target the rest of this document or
  `docs/A1_SYLLABUS.md` should be shaped to hit.

## 3. Sequencing principles

Sequencing is not calendar-driven ("Week 7"); it is driven by four explicit criteria, applied in
this priority order when they conflict:

1. **Communicative urgency.** Survival needs that unlock the most other learning come first:
   establishing identity (name, origin), numbers (impossible to avoid -- needed for age, phone
   numbers, prices, times, dates from the very first transactional exchange), and basic
   transactional phrases.
2. **Structural buildability.** A grammar point is never required before its prerequisite is
   taught. (The existing content mostly already respects this -- e.g. separable verbs before
   modal verbs, which also send a verb to the end -- and that ordering logic is preserved.)
3. **Spiral revisiting, not one-and-done.** A topic is not "finished" the first time it is taught.
   Family vocabulary reappears inside a later housing description ("meine Schwester wohnt bei
   mir"); directions vocabulary reappears inside a later past-tense narrative ("ich bin zur Bank
   gegangen"); this is deliberate interleaving, not incidental reuse.
4. **Decreasing scaffolding, increasing text/task length,** as competence accumulates: early units
   use short, fully-scaffolded exchanges; later units expect a learner to produce several connected
   sentences with less support.

**Unit size, honestly re-derived rather than assumed.** The existing plan's "16 weeks x 1 lesson"
was a reporting convenience, not a pedagogical judgment. For comparison, a classroom A1 program
(e.g. *Netzwerk neu A1*, *Schritte international Neu* 1+2) typically expects roughly **80-100
teaching hours** to reach A1, delivered across on the order of 60-100 short chapter sections, each
targeting one tightly scoped grammar/vocabulary/skill combination -- not one combination per week.
A self-paced app with spaced repetition and shorter attention spans per session should favor **more,
shorter units**, not fewer, longer ones: a single 35-40 minute "lesson" that tries to teach a
grammar point, 10+ vocabulary items, and all four skills at once is harder to focus on, harder to
schedule into a busy day, and harder to space-repeat sensibly than 3-5 shorter (12-20 minute)
micro-lessons covering the same ground.

The resulting structure: the 27 competencies above group into roughly **12-16 thematic units**
(largely, but not rigidly, following the existing topic sequence -- greetings, origins, numbers,
food, shopping, routines, directions, transport, family, housing, appointments, health,
work/study, employment, the past), each built from **several short micro-lessons** -- typically one
vocabulary-and-context micro-lesson, one or two grammar micro-lessons, one integrated
listening+reading micro-lesson, and one productive (writing+speaking) micro-lesson culminating in
a genuine task -- plus recurring, cross-unit **mixed-review sessions** that interleave material from
several earlier units, and periodic **partner-practice sessions** that are not tied to a single
unit at all. This is expected to land somewhere in the range of **60-90 micro-lessons** in total.
That range is a *consequence* of mapping real content needs onto realistic session lengths, stated
here only so the next implementation phase has a planning expectation to sanity-check against --
it is explicitly not a target to hit, and the real count should be allowed to land wherever the
competency map and content quality actually require, even if that means more or fewer.

## 4. Teaching method, by concept type

**Vocabulary.** Introduced in small, thematically and semantically related sets (roughly 6-10
items at a time, matching normal working-memory chunking limits), always inside a meaningful
example sentence, never as a bare bilingual word list in isolation. Every new item enters spaced
review (the existing SM-2 scheduler) from the moment it is first taught, not only after a lesson
"ends" -- there is no pedagogical reason to delay the first review interval.

**Grammar.** Inductive-then-explicit, not explicit-only: a learner first meets the pattern inside a
short, comprehensible dialogue or text and answers a few noticing/comprehension questions about it
*before* seeing the formal rule stated outright (the existing "demonstrate" stage, if resequenced
to come before, rather than after, "teach"); the explicit rule (the existing "teach" explanation)
then follows to support learners who want or need the label, not as the first thing they see.
Controlled practice immediately follows, but -- per Skill Acquisition Theory -- is followed by
*further* practice of the same pattern at later, spaced intervals and inside new combinations with
other material (the spiral revisiting from Section 3), not treated as complete after a single
exercise set.

**Pronunciation.** Currently close to absent in the existing content -- a line of caveat text on
speaking prompts, nothing structured. This becomes a first-class strand: targeted minimal-pair
listening-discrimination practice for the sounds genuinely difficult for English- and
Bangla-background learners (ü/ö vs. u/o, the ich-Laut/ach-Laut distinction, the uvular/alveolar r,
final-consonant devoicing, ß vs. ss, and word stress in compounds), introduced progressively
alongside the vocabulary/grammar that happens to contain them, not bundled into a single
undifferentiated "pronunciation" afterthought.

## 5. Practice design: a four-stage scaffolding continuum, per skill

Every competency's practice -- not only grammar -- moves through the same four stages, with support
withdrawn gradually:

1. **Controlled.** A single correct answer, often with a visible hint or limited options
   (multiple-choice, fill-in-the-blank with a hint, matching). Purpose: confirm the pattern was
   noticed correctly.
2. **Guided.** Still a single correct answer, but less scaffolding (no hint, a full sentence to
   reorder or produce, a short-answer comprehension question). Purpose: begin proceduralizing.
3. **Structured communicative.** A real exchange of information between two people (or, solo, a
   realistic simulated exchange) with a defined task and a right-shaped answer, but genuine
   content choice -- an information-gap task ("your partner has the timetable, you have the
   questions"), a role-divided dialogue, a short real-world form to fill in. This stage is where
   partner practice becomes structurally necessary, not optional (see Section 8) -- an
   information-gap task does not work solo, by design.
4. **Free communicative.** An open task with an authentic goal and no single correct output,
   assessed by rubric/criteria rather than an exact-match answer key (the existing
   writing_prompt/speaking_prompt format, but redesigned so the task itself -- not just the
   self-assessment checklist attached to it -- has a genuine communicative purpose, e.g. "write a
   message to a new study-group partner introducing yourself" rather than "write 3-4 sentences
   about yourself").

Every competency that must be *produced* (see the SP/W items in Section 2) needs at least one
stage-3 or stage-4 activity, not only stage-1/2 recognition checks -- the Output Hypothesis
argues recognition alone is insufficient evidence of having acquired a productive skill.

## 6. Assessment architecture

The existing model -- one `lesson_progress` row, one `objective_score`, one `is_mastered` boolean,
gated at a single global 80% threshold -- is replaced conceptually by **competency-level evidence**,
gathered continuously rather than decided in one sitting:

- A **competency** (one of the 27 items in Section 2, or a finer-grained grammar/vocabulary skill
  feeding into one) is considered demonstrated once a learner has succeeded at it across **more
  than one varied performance** -- e.g. correctly handling "asking for directions" in both a
  controlled fill-blank exercise and a later structured-communicative roleplay -- not from a single
  lucky multiple-choice guess, and not from repeating the *identical* exercise until it happens to
  be right.
- **Objective (auto-gradable) and productive (self/partner-assessed) evidence are both first-class,
  not separated into "counts toward mastery" and "doesn't."** The existing design explicitly
  excludes writing/speaking from `objective_score` -- defensible for a single numeric percentage
  (which really can only aggregate objectively-gradable items), but wrong for deciding whether a
  *productive* competency (most of the SP/W list in Section 2) has actually been demonstrated,
  since by definition only a production task can show that. The redesigned model tracks rubric
  criterion coverage for productive tasks as its own evidence type feeding the same
  competency-coverage record, not a side note excluded from it.
- **Formative, low-stakes checks throughout**, not only an end-of-lesson score: every controlled
  and guided exercise is itself a small piece of formative evidence as it happens, consistent with
  Black & Wiliam.
- **Cumulative, mixed-topic checkpoints** at the end of each thematic unit cluster (extending the
  existing `assessments` table's `checkpoint`/`exam` types, already present in the schema), timed
  by actual content coverage rather than a fixed calendar week.
- **No single global percentage threshold.** What "mastered" means differs legitimately by
  competency type: near-certain accuracy is reasonable to expect for a controlled grammar pattern
  with one correct answer; a productive speaking/writing task is better judged by rubric-criterion
  coverage over several attempts than by any percentage at all.

## 7. Retention (spaced repetition), extended beyond single words

The existing SM-2 scheduler (`src/lib/srs.js`, `tests/unit/srs.test.js`) is sound and kept as the
scheduling algorithm. What changes is *what* gets scheduled: not only vocabulary flashcards, but
grammar patterns and fixed useful phrases as their own reviewable items, and periodic **interleaved
mixed-review sessions** that deliberately pull items from several different earlier units in one
sitting (per Rohrer & Taylor's interleaving research) rather than reviewing one topic in isolation
right after teaching it. The existing plan's single "Week 16: revision" at the very end of the
course is replaced by **recurring** mixed review throughout, with a final cumulative review as the
last of many, not the only one.

## 8. Individual and partner learning

Partner practice stops being a same-content "I did this alone / with a partner" toggle on an
otherwise identical solo prompt (the only form it currently takes) and becomes a **structurally
distinct activity type**: information-gap tasks (each partner is given different information and
must talk to complete a shared task -- e.g. one partner has a timetable with gaps, the other has
the missing times), jigsaw tasks (each partner reads half a text and must explain it to the other),
and role-divided dialogues where the two roles are genuinely different, not mirror images of each
other. These tie naturally into the study-group/session features already in the schema
(`supabase/migrations/00006_groups.sql` and related), so a partner task can be attached to a real
scheduled study-group session rather than only hypothesized in a prompt's instructions. Solo
practice remains the default and the only requirement for recognition-level (stages 1-2) work;
partner practice becomes the expected mode specifically for stage-3 structured-communicative tasks,
with a clearly-marked solo fallback (a simulated partner script) for a learner without one at that
moment, so the requirement never blocks someone studying alone.

## 9. Software/architecture implications (summary; detailed design is the next artifact)

This document is pedagogy, not a migration plan, but it has concrete, foreseeable consequences for
the data model that are worth naming now so the next phase isn't a surprise:

- A first-class representation of the **27 competencies** (or a finer-grained breakdown feeding
  them), separate from "lesson," so progress can be tracked per competency and evidenced from
  multiple exercises/lessons, not only computed per lesson.
- **Finer-grained content units** ("micro-lessons") below the current one-lesson-per-module
  granularity, each still belonging to a thematic unit (module), but shorter and single-focus.
- **Exercise/content tagging by competency**, not only the current free-text `skill_focus` array,
  so a competency's coverage can be queried directly.
- A genuinely distinct **information-gap/jigsaw/role-divided content shape**, not a reuse of the
  existing `speaking_prompt`/`writing_prompt` shapes with a partner flag.
- An extension of the mastery computation (`complete_lesson()` and `lesson_progress`, or a
  parallel `competency_progress`-style table) from a single-lesson score/boolean to multi-evidence
  competency coverage.
- Everything above is additive to the existing schema: new tables/columns layered on top, existing
  `courses`/`modules`/`lessons`/`exercises`/`vocabulary`/`assessments` tables and their RLS/grant
  patterns kept and extended rather than dropped, consistent with this project's append-only
  migration convention and the standing instruction to preserve user data and existing security
  protections through any redesign.

## 10. Implementation roadmap

This document is Phase A. The phases that follow, each a separate, reviewable unit of work:

- **Phase B -- detailed syllabus table. Done -- see `docs/A1_SYLLABUS.md`.** Maps every one of the
  27 competencies in Section 2 (originally miscounted as 28 while enumerating 25; corrected and
  extended to 27 per Section 2a's audit) to the specific grammar points, vocabulary, and thematic
  unit that teaches it (16 thematic units, replacing the old 16-calendar-week list with a
  content-driven one of the same size by coincidence, not by target), plus the cross-cutting
  strands (pronunciation, repair strategies, formality, interleaved review, partner practice) that
  deliberately don't belong to a single unit. This is the concrete content plan
  `docs/CURRICULUM.md` will be rewritten to reflect once Phases C-D give it real schema and
  content to describe.
- **Phase C -- schema design. Done -- see `supabase/migrations/00035_competency_framework.sql` and
  `00036_retention_and_curriculum_versioning.sql`, and `docs/SECURITY.md`'s "Competency framework"
  section for the full writeup.** Adds `competencies`, `competency_prerequisites`,
  `exercise_competencies`, `competency_evidence` (the typed, append-only evidence ledger), and
  `competency_progress` (fully derived, never directly written), plus extends `flashcards` to
  schedule a competency alongside a vocabulary word and `courses` to support curriculum versioning.
  Verified locally only (`npx supabase db reset`, `npx vitest run` 114/114, `npx eslint .` clean) --
  nothing has been applied to the hosted project.
- **Phase D -- content transition. Re-tagging done; first net-new content authored.** Every
  evidence-bearing exercise in the original weeks 1-16 is tagged into `exercise_competencies`
  (`supabase/seed.sql`'s closing block), mapping each week's exercises onto the competencies that
  week anchors, mode-matching exercise types (e.g. a `listening_comprehension` exercise, for a
  listening competency) as primary evidence and every other graded exercise in that week as
  reinforcement. Two genuinely new lessons have since been authored, not just retagged, to close
  the two concrete content gaps that audit (and a direct read of week 1's actual exercises) found --
  see `docs/SECURITY.md`'s "Net-new content" section: a second lesson under week 1's module
  ("Wenn man etwas nicht versteht", 9 exercises) actually teaches the SI7 repair-strategy phrases
  that were tagged onto week 1 but never taught anywhere, and a new unit-6 module (week_number 17,
  "Free time, hobbies and preferences", 12 exercises) gives SI9 its first content at all --
  including a genuine two-role information-gap partner task and two minimal-pair pronunciation
  drills (reusing the `listening_comprehension` type's existing TTS playback, not a new exercise
  type). SI9 went from 0 tagged exercises to 9. Still not started: broader interleaved pronunciation
  coverage across the remaining weeks, and a review of every *other* existing week's content against
  this architecture (Phase D's own priority #2 -- "do not assume tagging alone makes old content
  suitable" -- has only been checked for weeks 1 and (by necessity) 17 so far, not weeks 2-16).
- **Phase E -- assessment/mastery rework. First slice done.** The `/learn` page's real submission
  path now feeds every exercise attempt into the competency evidence ledger
  (`src/lib/queries/curriculum.js`'s `syncCompetencyEvidenceForAttempt`), not just the database RPCs
  in isolation -- see `docs/SECURITY.md`'s "Competency evidence wiring" section, including a real
  bug this found and fixed (`00037`). "Independent evidence" was then tightened to mean genuinely
  distinct demonstrations rather than repeated identical submissions: `00038` counts distinct
  `exercise_id`/`practice_session_id` toward the `'demonstrated'`/`'verified'` thresholds, so
  retrying the same exercise twice no longer counts as two independent pieces of evidence -- see
  `docs/SECURITY.md`'s "Genuinely independent evidence" section. `record_partner_assessment` now
  has a real UI front door -- the groups page's "Assess a partner" dialog, scoped to spoken
  competencies with their CEFR description shown as the rubric -- see `docs/SECURITY.md`'s
  "Partner-assessment UI" section. Still ahead: replacing `lesson_progress`'s single-lesson-score
  mastery gate itself with the competency-coverage model, rather than computing both in parallel,
  and surfacing partner-assessment notes back to the subject.
- **Phase F -- UI propagation.** Carry the new model through the planner, dashboard, learn page,
  landing page, and mobile experience, so a learner sees competency progress, not just a lesson
  list, and the planner recommends by competency gap, not only by the next unopened lesson.
- **Phase G -- testing and documentation.** Full regression of the existing RLS/mastery/invitation
  test suites plus new coverage for every new table and computation, and a rewritten
  `docs/CURRICULUM.md` reflecting what was actually built, in the same honest voice as its existing
  audit notes -- including stating plainly, as before, that an AI-assisted, non-native review is
  not a substitute for a qualified German teacher's review before relying on this with real
  beginners.

No destructive operation against production data is part of any of these phases; every schema
change is additive, and existing accounts, progress history, and security protections are
preserved throughout, per this repo's own standing constraints.
