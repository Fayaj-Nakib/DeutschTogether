-- Two more additive pieces from docs/EDUCATIONAL_ARCHITECTURE.md Section 9 /
-- docs/A1_SYLLABUS.md Section 5, kept in their own migration since each
-- alters an existing table rather than introducing new ones:
--
-- 1. Retention scheduling beyond single vocabulary words (Section 7: "the
--    existing SM-2 scheduler... extended to grammar patterns and fixed
--    useful phrases as their own reviewable items"). Rather than a parallel
--    scheduler, `flashcards` is generalised to schedule either a vocabulary
--    item (as it always has) or a competency (new) -- same table, same
--    SM-2 columns, same review UI, same `tests/unit/srs.test.js` algorithm,
--    different reviewable subject. A flashcard's subject is still exactly
--    one thing, enforced by the CHECK constraint below, not an either/or
--    left to application code to keep straight.
--
-- 2. Curriculum versioning (explicitly asked for): rather than editing the
--    existing A1 course's rows in place once Phase D content transition
--    starts, a new course row is created as a new version, with
--    `superseded_by` pointing from the old version to the new one once it
--    exists. Existing enrollments/lesson_progress/exercise_attempts keep
--    pointing at the old course's lessons/exercises exactly as before --
--    nothing here deletes or reassigns a single existing row. This is what
--    lets Phase D "preserve legitimate learner history" while still not
--    being forced to retrofit the old course's rows into the new
--    competency-based design.

alter table public.flashcards
  alter column vocabulary_id drop not null;

alter table public.flashcards
  add column if not exists competency_id uuid references public.competencies (id) on delete cascade;

alter table public.flashcards
  drop constraint if exists flashcards_subject_check;
alter table public.flashcards
  add constraint flashcards_subject_check check (
    (vocabulary_id is not null and competency_id is null)
    or (vocabulary_id is null and competency_id is not null)
  );

-- The existing `unique (user_id, vocabulary_id)` constraint already allows
-- this safely: Postgres treats each NULL as distinct for uniqueness
-- purposes, so rows with vocabulary_id = null (i.e. competency flashcards)
-- never collide with each other under that constraint. A second,
-- equivalent constraint is needed to stop duplicate competency flashcards
-- for the same (user, competency) pair, for the same reason.
alter table public.flashcards
  drop constraint if exists flashcards_user_id_competency_id_key;
alter table public.flashcards
  add constraint flashcards_user_id_competency_id_key unique (user_id, competency_id);

create index if not exists idx_flashcards_competency on public.flashcards (competency_id);

-- No RLS/grant change needed: `flashcards` already has an owner-rw policy
-- and an existing table-level grant to authenticated (00005, 00016) that
-- cover every column, including the two added here.

-- ---------------------------------------------------------------------------
alter table public.courses
  add column if not exists version int not null default 1,
  add column if not exists superseded_by uuid references public.courses (id) on delete set null;

create index if not exists idx_courses_superseded_by on public.courses (superseded_by);

comment on column public.courses.version is
  'Curriculum version within this CEFR level. A new pedagogical design (e.g. the competency-based A1 redesign in docs/EDUCATIONAL_ARCHITECTURE.md) is added as a NEW row with a higher version, never by editing an existing course''s rows in place -- existing enrollments/lesson_progress keep referencing the old version''s lessons unchanged.';
comment on column public.courses.superseded_by is
  'Set on an old course once a newer version exists, so the app can point existing learners toward it without deleting their history. Null means this is the current version (or has not been superseded).';

comment on column public.modules.week_number is
  'Historically a calendar week within a 16-week plan. Per docs/A1_SYLLABUS.md, a course''s thematic units are no longer calendar-bound -- this column is reused as a plain sequence/unit-order number (1..N within the course), not a literal week, for any course designed under the new architecture.';

-- No RLS/grant change needed: `courses`/`modules` already have admin-write,
-- authenticated-read policies and table-level grants (00003, 00016) that
-- cover every column, including the two added to `courses` here.
