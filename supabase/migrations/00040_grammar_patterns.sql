-- Grammar-pattern retention and targeted weak-concept remediation
-- (redesign brief's governing continuation message, item 3): "Design and
-- implement grammar-pattern retention and targeted weak-concept
-- remediation. Introduce appropriate schema and content changes where
-- necessary."
--
-- `competencies` (00035) are communicative can-dos ("ask for directions");
-- they deliberately do not represent the structural grammar point behind
-- them ("the formal imperative", "separable verbs"). A learner can keep
-- mixing up `müssen`'s word order specifically while still passing
-- exercises tagged to the broader competency that happens to use it, and
-- nothing in the schema lets the app notice that one *specific* structural
-- pattern is the recurring problem, or schedule that specific pattern for
-- spaced review the way vocabulary and competencies already are. This adds
-- a parallel, additive tracking axis for grammar points themselves -- it
-- changes nothing about `competencies`, `exercises`, or `lesson_progress`.

create table if not exists public.grammar_patterns (
  id uuid primary key default gen_random_uuid(),
  cefr_level_id uuid not null references public.cefr_levels (id) on delete cascade,
  code text not null unique, -- 'GP1', 'GP2', ...
  title text not null,       -- short label, e.g. "Separable verbs"
  description text not null, -- the rule itself, in plain terms
  example_de text not null,
  example_en text not null,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_grammar_patterns_level on public.grammar_patterns (cefr_level_id);

do $$ begin
  create trigger grammar_patterns_set_updated_at before update on public.grammar_patterns
    for each row execute function public.set_updated_at();
exception when duplicate_object then null; end $$;

-- Tagging of exercises by grammar pattern, mirroring exercise_competencies
-- exactly (same is_primary distinction: the exercise that actually teaches/
-- drills the pattern vs. one that merely uses it in passing).
create table if not exists public.exercise_grammar_patterns (
  id uuid primary key default gen_random_uuid(),
  exercise_id uuid not null references public.exercises (id) on delete cascade,
  grammar_pattern_id uuid not null references public.grammar_patterns (id) on delete cascade,
  is_primary boolean not null default true,
  created_at timestamptz not null default now(),
  unique (exercise_id, grammar_pattern_id)
);

create index if not exists idx_exercise_grammar_patterns_exercise on public.exercise_grammar_patterns (exercise_id);
create index if not exists idx_exercise_grammar_patterns_pattern on public.exercise_grammar_patterns (grammar_pattern_id);

-- ---------------------------------------------------------------------------
-- Retention: a grammar pattern reuses the exact same flashcards/SM-2 queue
-- vocabulary and competencies already use (src/lib/srs.js), rather than a
-- parallel scheduling system. `flashcards_subject_check` (00036) currently
-- requires exactly one of vocabulary_id/competency_id; extended here to
-- exactly one of the three.
-- ---------------------------------------------------------------------------
alter table public.flashcards
  add column if not exists grammar_pattern_id uuid references public.grammar_patterns (id) on delete cascade;

alter table public.flashcards
  drop constraint if exists flashcards_subject_check;

alter table public.flashcards
  add constraint flashcards_subject_check check (
    (vocabulary_id is not null and competency_id is null and grammar_pattern_id is null)
    or (vocabulary_id is null and competency_id is not null and grammar_pattern_id is null)
    or (vocabulary_id is null and competency_id is null and grammar_pattern_id is not null)
  );

alter table public.flashcards
  add constraint flashcards_user_id_grammar_pattern_id_key unique (user_id, grammar_pattern_id);

create index if not exists idx_flashcards_grammar_pattern on public.flashcards (grammar_pattern_id);
-- No RLS/grant change needed on flashcards itself: the existing owner-rw
-- policy and its matching grant (00016/00036) already cover every column.

-- ---------------------------------------------------------------------------
-- RLS -- mirrors competencies/exercise_competencies (00035) exactly:
-- readable by every authenticated user (this is curriculum structure, not
-- learner data), writable only by an admin.
-- ---------------------------------------------------------------------------
alter table public.grammar_patterns enable row level security;
alter table public.exercise_grammar_patterns enable row level security;

create policy "grammar_patterns: authenticated can read" on public.grammar_patterns for select to authenticated using (true);
create policy "grammar_patterns: admin can write" on public.grammar_patterns for all using (public.is_admin()) with check (public.is_admin());

create policy "exercise_grammar_patterns: authenticated can read" on public.exercise_grammar_patterns for select to authenticated using (true);
create policy "exercise_grammar_patterns: admin can write" on public.exercise_grammar_patterns for all using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- Explicit Data-API grants, per AGENTS.md rule 2: scoped to exactly what the
-- RLS policies above allow, nothing more. `anon` gets nothing.
--
-- The local Supabase CLI auto-grants broad privileges (including UPDATE) to
-- anon/authenticated on a brand-new table at CREATE TABLE time, which the
-- hosted project's real defaults do not do (found and documented in
-- docs/SECURITY.md's "Information-gap role isolation" section, earlier this
-- session) -- revoke first so local testing matches hosted behavior exactly.
-- ---------------------------------------------------------------------------
revoke all on public.grammar_patterns from anon, authenticated;
revoke all on public.exercise_grammar_patterns from anon, authenticated;

grant select, insert, update, delete on public.grammar_patterns to authenticated;
grant select, insert, update, delete on public.exercise_grammar_patterns to authenticated;
