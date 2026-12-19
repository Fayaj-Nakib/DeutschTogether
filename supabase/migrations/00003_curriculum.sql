-- Curriculum hierarchy: Language -> CEFR level -> Course -> Module -> Lesson -> Exercise.
-- Draft/published separation lives on every content table via `status`, so
-- admins can build content without exposing it to learners.

create table if not exists public.languages (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,          -- 'de'
  name text not null                  -- 'German'
);

create table if not exists public.cefr_levels (
  id uuid primary key default gen_random_uuid(),
  language_id uuid not null references public.languages (id) on delete cascade,
  code text not null check (code in ('A1', 'A2', 'B1', 'B2')),
  title text not null,
  sort_order int not null,
  unique (language_id, code)
);

create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  cefr_level_id uuid not null references public.cefr_levels (id) on delete cascade,
  title text not null,
  description text,
  sort_order int not null default 0,
  status text not null default 'draft' check (status in ('draft', 'published')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.modules (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses (id) on delete cascade,
  title text not null,
  description text,
  week_number int not null check (week_number between 1 and 52),
  sort_order int not null default 0,
  status text not null default 'draft' check (status in ('draft', 'published', 'planned')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (course_id, week_number)
);

create table if not exists public.lessons (
  id uuid primary key default gen_random_uuid(),
  module_id uuid not null references public.modules (id) on delete cascade,
  title text not null,
  description text,
  skill_focus text[] not null default '{}', -- subset of speaking/listening/reading/writing/grammar/vocabulary/pronunciation
  sort_order int not null default 0,
  status text not null default 'draft' check (status in ('draft', 'published', 'planned')),
  estimated_minutes int not null default 20,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.exercises (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  skill text not null check (skill in (
    'speaking', 'listening', 'reading', 'writing', 'grammar', 'vocabulary', 'pronunciation'
  )),
  type text not null check (type in (
    'multiple_choice', 'fill_blank', 'sentence_order', 'matching',
    'listening_comprehension', 'reading_comprehension', 'writing_prompt',
    'speaking_prompt', 'flashcard_set'
  )),
  prompt text not null,
  content jsonb not null default '{}',         -- options, audio/text refs, passage, etc.
  correct_answer jsonb,                         -- null for subjective (writing/speaking) exercises
  explanation text,
  points int not null default 10,
  sort_order int not null default 0,
  status text not null default 'draft' check (status in ('draft', 'published', 'planned')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.curriculum_resources (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid references public.lessons (id) on delete cascade,
  title text not null,
  url text not null,
  provider text not null, -- 'DW Nicos Weg', 'Goethe-Institut', 'VHS-Lernportal', 'Easy German', ...
  description text,
  resource_type text not null default 'external_link' check (resource_type in (
    'external_link', 'dictionary', 'audio', 'video', 'reading'
  )),
  created_at timestamptz not null default now()
);

create index if not exists idx_cefr_levels_language on public.cefr_levels (language_id);
create index if not exists idx_courses_level on public.courses (cefr_level_id);
create index if not exists idx_modules_course on public.modules (course_id);
create index if not exists idx_lessons_module on public.lessons (module_id);
create index if not exists idx_exercises_lesson on public.exercises (lesson_id);
create index if not exists idx_resources_lesson on public.curriculum_resources (lesson_id);

do $$ begin
  create trigger courses_set_updated_at before update on public.courses for each row execute function public.set_updated_at();
exception when duplicate_object then null; end $$;

do $$ begin
  create trigger modules_set_updated_at before update on public.modules for each row execute function public.set_updated_at();
exception when duplicate_object then null; end $$;

do $$ begin
  create trigger lessons_set_updated_at before update on public.lessons for each row execute function public.set_updated_at();
exception when duplicate_object then null; end $$;

do $$ begin
  create trigger exercises_set_updated_at before update on public.exercises for each row execute function public.set_updated_at();
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- RLS: curriculum content is readable by anyone authenticated when
-- published; admins can read/write everything (draft included).
-- ---------------------------------------------------------------------------
alter table public.languages enable row level security;
alter table public.cefr_levels enable row level security;
alter table public.courses enable row level security;
alter table public.modules enable row level security;
alter table public.lessons enable row level security;
alter table public.exercises enable row level security;
alter table public.curriculum_resources enable row level security;

create policy "languages: authenticated can read" on public.languages for select to authenticated using (true);
create policy "languages: admin can write" on public.languages for all using (public.is_admin()) with check (public.is_admin());

create policy "cefr_levels: authenticated can read" on public.cefr_levels for select to authenticated using (true);
create policy "cefr_levels: admin can write" on public.cefr_levels for all using (public.is_admin()) with check (public.is_admin());

create policy "courses: published visible to authenticated" on public.courses for select to authenticated
  using (status = 'published' or public.is_admin());
create policy "courses: admin can write" on public.courses for all using (public.is_admin()) with check (public.is_admin());

create policy "modules: published visible to authenticated" on public.modules for select to authenticated
  using (status in ('published', 'planned') or public.is_admin());
create policy "modules: admin can write" on public.modules for all using (public.is_admin()) with check (public.is_admin());

create policy "lessons: published visible to authenticated" on public.lessons for select to authenticated
  using (status in ('published', 'planned') or public.is_admin());
create policy "lessons: admin can write" on public.lessons for all using (public.is_admin()) with check (public.is_admin());

create policy "exercises: published visible to authenticated" on public.exercises for select to authenticated
  using (status = 'published' or public.is_admin());
create policy "exercises: admin can write" on public.exercises for all using (public.is_admin()) with check (public.is_admin());

create policy "resources: authenticated can read" on public.curriculum_resources for select to authenticated using (true);
create policy "resources: admin can write" on public.curriculum_resources for all using (public.is_admin()) with check (public.is_admin());
