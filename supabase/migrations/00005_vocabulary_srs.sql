-- Vocabulary bank (shared curriculum words + custom learner-created words)
-- and the spaced-repetition system: one flashcard per (user, vocabulary)
-- pair, scheduled with a documented SM-2 variant (see docs/CURRICULUM.md).

create table if not exists public.vocabulary (
  id uuid primary key default gen_random_uuid(),
  language_id uuid not null references public.languages (id) on delete cascade,
  german_word text not null,
  article text check (article in ('der', 'die', 'das')),
  plural_form text,
  english_meaning text not null,
  example_sentence_de text,
  example_sentence_en text,
  cefr_level_id uuid references public.cefr_levels (id) on delete set null,
  lesson_id uuid references public.lessons (id) on delete set null,
  is_custom boolean not null default false,
  owner_id uuid references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint custom_vocab_has_owner check ((is_custom and owner_id is not null) or (not is_custom and owner_id is null))
);

create index if not exists idx_vocabulary_level on public.vocabulary (cefr_level_id);
create index if not exists idx_vocabulary_lesson on public.vocabulary (lesson_id);
create index if not exists idx_vocabulary_owner on public.vocabulary (owner_id);
create index if not exists idx_vocabulary_word_trgm on public.vocabulary using gin (german_word gin_trgm_ops);

alter table public.vocabulary enable row level security;

create policy "vocabulary: shared words readable by authenticated" on public.vocabulary for select to authenticated
  using (not is_custom or owner_id = auth.uid() or public.is_admin());

create policy "vocabulary: admin manages shared words" on public.vocabulary for all
  using (not is_custom and public.is_admin())
  with check (not is_custom and public.is_admin());

create policy "vocabulary: owner manages custom words" on public.vocabulary for all
  using (is_custom and owner_id = auth.uid())
  with check (is_custom and owner_id = auth.uid());

-- ---------------------------------------------------------------------------
create table if not exists public.flashcards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  vocabulary_id uuid not null references public.vocabulary (id) on delete cascade,
  repetitions int not null default 0,
  ease_factor numeric(4, 2) not null default 2.5,
  interval_days numeric(6, 2) not null default 0,
  due_at timestamptz not null default now(),
  last_rating text check (last_rating in ('again', 'hard', 'good', 'easy')),
  last_reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, vocabulary_id)
);

create index if not exists idx_flashcards_user_due on public.flashcards (user_id, due_at);

alter table public.flashcards enable row level security;

create policy "flashcards: owner rw" on public.flashcards for all
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid());

create table if not exists public.flashcard_reviews (
  id uuid primary key default gen_random_uuid(),
  flashcard_id uuid not null references public.flashcards (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  rating text not null check (rating in ('again', 'hard', 'good', 'easy')),
  interval_before numeric(6, 2) not null,
  interval_after numeric(6, 2) not null,
  reviewed_at timestamptz not null default now()
);

create index if not exists idx_flashcard_reviews_user on public.flashcard_reviews (user_id, reviewed_at);

alter table public.flashcard_reviews enable row level security;

create policy "flashcard_reviews: owner rw" on public.flashcard_reviews for all
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid());

-- ---------------------------------------------------------------------------
create table if not exists public.mistake_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  exercise_id uuid references public.exercises (id) on delete set null,
  exercise_attempt_id uuid references public.exercise_attempts (id) on delete set null,
  skill_area text not null check (skill_area in (
    'speaking', 'listening', 'reading', 'writing', 'grammar', 'vocabulary', 'pronunciation'
  )),
  description text not null,
  resolved boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_mistake_logs_user on public.mistake_logs (user_id, resolved);

alter table public.mistake_logs enable row level security;

create policy "mistake_logs: owner rw" on public.mistake_logs for all
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid());
