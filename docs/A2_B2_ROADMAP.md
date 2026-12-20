# A2/B1/B2 roadmap

**Status: planning only. Nothing below exists in the database yet** -- no `courses`, `modules`,
`lessons`, `competencies`, or `grammar_patterns` rows above A1. This document exists only because
`docs/ROADMAP.md`'s content roadmap and `docs/IMPLEMENTATION_CHECKLIST.md` both tracked "an A2-B2
roadmap document" as an open item; it is a thematic outline for whoever authors that content next,
not a claim that any of it is built, and not itself new lesson content (consistent with this
project's standing original-content-only rule -- the topic/grammar-point labels below are standard,
public CEFR descriptors, the same kind already used in docs/CURRICULUM.md's A1 table, not text
copied from any provider).

## Why A2 first, and how it should reuse what A1 already built

Nothing about the architecture needs to change for A2. The same schema (`courses` -> `modules` ->
`lessons` -> `exercises`, `competencies`/`competency_prerequisites`, `grammar_patterns`) that
carries A1 carries every higher level: a new `courses` row with `cefr_level_id` pointing at the
existing `cefr_levels` row for `A2`, built the same way `supabase/seed.sql` built A1. The one
cross-level design decision worth making explicitly before authoring starts: whether any A2
competency should declare an A1 competency as its `competency_prerequisites` row (e.g. an A2
Perfekt-tense competency building on A1's). Recommended yes, since the planner
(`src/lib/planner.js`) already uses that table to avoid unnecessary repetition -- the mechanism
just has nothing to link to yet.

## Proposed A2 unit outline (topics and grammar focus only, not lesson content)

Modeled on standard CEFR A2 "can-do" territory (Goethe-Institut's own public A2 framework
descriptors, which this app does not reproduce text from, only orients against) and on how A1's own
progression in docs/CURRICULUM.md built up gradually:

| Unit | Topic | Grammar focus (building on A1) |
|---|---|---|
| 1 | Describing your daily routine in detail | Reflexive verbs beyond A1's set, time expressions (um, gegen, nach) |
| 2 | Talking about the past | Präteritum of common verbs (alongside the A1-taught Perfekt), narrating a sequence of events |
| 3 | Making comparisons | Comparative/superlative adjectives (irregular forms), "genauso ... wie" |
| 4 | Future plans | werden-future, time adverbs for future (bald, nächste Woche), alongside A1's present-tense-for-future |
| 5 | Giving reasons and opinions | weil/deshalb/trotzdem, subordinate clause word order |
| 6 | Describing people and things | Adjective endings (declension), relative clauses (der/die/das as relative pronouns) |
| 7 | Health and the body in more detail | Modal verbs in the past (musste, konnte, wollte), body-part vocabulary beyond A1's |
| 8 | Work and workplace communication | Dative verbs, formal requests (Könnten Sie ...?) |
| 9 | Travel and getting around | Prepositions with dative/accusative in context, asking for/giving more detailed directions |
| 10 | Media, news, and simple opinions | Indirect speech basics, expressing agreement/disagreement |
| 11 | Making and responding to complaints | Konjunktiv II basics (ich würde, ich hätte gern) for polite requests/hypotheticals |
| 12 | A2 cumulative review | Mixed review across all of the above, same structure as A1's Week 16/17 review units |

Each unit would follow the same two-lesson (Part 1/Part 2) shape, pedagogy stages
(teach/demonstrate/guided_practice/independent_practice/assessment), and skill coverage
(reading/listening/writing/speaking/grammar/vocabulary) that docs/CURRICULUM.md documents for A1,
plus its own `competencies`/`grammar_patterns` and at least one standalone assessment per 3-4
units, matching A1's now-closed "every competency independently assessed" standard
(docs/CURRICULUM.md's 2026-12-20 dated section).

## What authoring this would actually take

Per unit, roughly the same work as one A1 unit took: vocabulary (10-15 words), ~10-11 exercises
across the pedagogy stages, 1-2 external resource links (DW Nicos Weg/Goethe-Institut/VHS-Lernportal
already cover A2 content, same providers A1 links to), and competency/grammar-pattern tagging. This
is a large, separate content-authoring effort -- realistically comparable in total size to the whole
A1 build this session did across several passes -- not something to start opportunistically inside
an unrelated task. B1 and B2 are not outlined here at all; revisit once A2 is actually built and
the same planning exercise can be repeated with real experience from it.
