# Database

PostgreSQL via Supabase. All schema lives in `supabase/migrations/*.sql`, applied in order and
never edited after the fact (append-only; see AGENTS.md). Seed content is in `supabase/seed.sql`.

For the current existing-database recovery, see
[release readiness](./RELEASE_READINESS_2026-12-23.md). Migrations through 00048 must apply
before the operator calls 00046's reconciliation and 00047's expansion. Neither is a Data API
entry point. The original 00041/00044 transition is superseded.

00045 permits unit ordinal 0 in modules/assessments. 00048 adds owner-scoped
`learner_preferences.foundations_skipped` and content metadata `lessons.is_optional`, both
non-null booleans defaulting to false. Existing table grants and RLS still apply. These are
planning choices, not mastery/evidence writes. No new public table or client privilege is added.

## Naming / normalisation decisions

- **`user_roles` is a separate table from `profiles`**, not a `role` column on `profiles`.
  `profiles` is updatable by its owner; if `role` lived there, a learner could grant themselves
  admin by editing their own profile row. `user_roles` has no client-writable INSERT/UPDATE
  policy at all -- the only way into it is `promote_to_admin()`, itself gated on the caller
  already being an admin (see docs/SECURITY.md).
- **`vocabulary` holds both shared curriculum words and custom learner words** (`is_custom` +
  `owner_id`), rather than two separate tables, because flashcards (`flashcards.vocabulary_id`)
  need a single foreign key target regardless of a word's origin. A CHECK constraint enforces
  `is_custom <-> owner_id` consistency.
- **`exercises.correct_answer` is nullable** because writing/speaking prompts are self-assessed,
  not auto-graded -- there is no single correct answer to store.
- **`assessment_questions` is a separate table from `exercises`**, even though both hold
  gradable prompts, because assessments need independent question banks, scoring weights and
  attempt/answer tracking that shouldn't couple to the day-to-day lesson exercise flow.
- **IDs are UUIDs (`gen_random_uuid()`)** everywhere, not serials, so client-generated inserts
  (e.g. a new study group) never need a round trip just to learn their own ID before a dependent
  insert, and IDs never leak row counts.
- **Timestamps are `timestamptz`**, always. Learner-facing day boundaries are computed from a
  stored IANA `timezone` string at query/render time (see docs/CURRICULUM.md's planner section),
  never baked into a stored "local date" column, so DST changes don't silently corrupt old data.

## Entity map

```
languages -> cefr_levels -> courses -> modules -> lessons -> exercises
                                              \-> curriculum_resources

profiles (1:1 with auth.users) -> learner_preferences
                                -> enrollments -> lesson_progress
                                -> study_plans -> daily_assignments -> exercise_attempts
                                -> flashcards -> flashcard_reviews
                                -> mistake_logs
                                -> user_feedback, notifications

vocabulary (shared or is_custom+owner_id) <- flashcards

study_groups -> group_members
             -> group_invitations (secure single-use tokens)
             -> practice_sessions -> session_participants
                                   -> session_feedback (private to its author)
user_blocks, reports (abuse handling)

assessments -> assessment_questions
            -> assessment_attempts -> assessment_answers

beta_invitations (individual email allow-list, 00015)
registration_settings (singleton: active registration_mode, 00043)
registration_links (admin-generated reusable signup links, 00043)
```

### Additions on 26 December 2026 (00050, 00051)

- **`exercise_prompt_aliases`** (00050). Columns `exercise_id`, `prompt`, `recorded_at`; primary key
  `(exercise_id, prompt)`.
  - A trigger on `exercises` records every prompt an exercise had before an edit, whether the edit
    came from a migration or from the admin UI.
  - The curriculum functions (`reconcile_a1_curriculum`, `apply_a1_pedagogy_updates`,
    `apply_a1_quality_corrections`, re-emitted in 00050) fall back to these recorded prompts when
    no exact prompt matches. Editing a prompt therefore keeps the exercise ID and all learner
    history, and a later release never inserts a duplicate.
  - Each release step restores the prompt it defines. To change a prompt permanently, change it
    in a correction function, as `apply_a1_wording_corrections()` does (00050, runs last).
  - RLS is on; admins may read through the Data API (`grant select ... to authenticated`, policy
    `is_admin()`); nobody writes except the trigger. The table may only grow: the release
    preservation check fails if a row disappears.
- **`assessment_attempts.auto_score`, `auto_max_score`** (00051): server-computed points for
  automatically graded questions only. Null for attempts submitted before 00051.
- **Triggers `grade_assessment_answer` and `finalize_assessment_attempt`** (00051): see
  docs/SECURITY.md, "Assessment grading is server-authoritative".

## Row Level Security

Every table has RLS enabled. The pattern, consistently:

- **Owner-scoped tables** (preferences, progress, attempts, flashcards, mistake logs, feedback):
  `user_id = auth.uid()` on every policy, plus `OR is_admin()` for admin visibility.
- **Published-content tables** (courses/modules/lessons/exercises): visible to any authenticated
  user when `status = 'published'` (or `'planned'` for modules/lessons, so the roadmap is visible
  even before content exists), otherwise admin-only. Writes are admin-only.
- **Group tables**: membership is checked through `is_group_member(group_id)` /
  `is_group_owner(group_id)`, SECURITY DEFINER functions owned by the migration-running role, so
  a policy on `group_members` never has to query `group_members` from within its own policy
  (which would recurse). See `supabase/migrations/00006_groups.sql`.
- **Invitations** have no SELECT policy reachable by someone holding only a token -- that would
  let a token-guesser enumerate groups. Instead `get_invitation_preview()` and
  `accept_group_invitation()` (SECURITY DEFINER RPCs) resolve a token server-side and return only
  what's needed to render an accept/decline screen.
- **Registration gate** (`00043_registration_modes.sql`): `registration_settings` (one row,
  `id boolean primary key default true check (id)`) and `registration_links` are admin-only on
  every column -- `anon` has no table grant on either. A pre-authenticated signup page still needs
  to read the active mode and validate a link token before the visitor has any session at all, so
  `get_registration_mode()` and `validate_registration_link()` are the first two functions in this
  codebase granted to `anon` (the rest of this file's functions are `authenticated`-only); both are
  `SECURITY DEFINER`, read-only, and return nothing beyond a mode string or a token's validity/
  label. The actual gate is enforced inside `handle_new_user()` itself (same trigger `00015`
  already used for the individual-invitation allow-list, which this migration extends rather than
  replaces -- see its own header comment), so hiding or disabling the signup page's pre-checks
  changes nothing about whether a signup is actually accepted.

Full policy-by-policy reasoning and the authorization test results are in docs/SECURITY.md.

**Data-API grants (below RLS, since this project's hosted Supabase project):** a table-level
`GRANT` is checked before any RLS policy is -- this app's hosted project does not auto-grant one
to a new table the way the local CLI's stack still does. `00016_explicit_api_grants.sql` grants
each table exactly what its own policies already allow, per role; see docs/SECURITY.md's
"Deployment-compatibility audit" section for the full reasoning and how it was verified without
touching the hosted project. A new table's migration must add its own explicit grant too
(AGENTS.md rule 2).

## Local development

```bash
npx supabase start   # Postgres 15, Auth, Storage, Studio, all in Docker, no account needed
npx supabase db reset  # reapplies every migration + seed.sql from scratch
```

`supabase/config.toml` pins the local stack's ports and disables email confirmation for faster
local signup loops. None of this touches a hosted project unless you point `NEXT_PUBLIC_SUPABASE_URL`
at one.

## Backup / restore

For a hosted Supabase project: Supabase's own daily backups (free tier: point-in-time varies by
plan) plus `supabase db dump` against the project's connection string for an on-demand logical
backup before any risky migration. Restore via `psql` against a fresh project using that dump.
This is documented, not automated, in this MVP -- see docs/ROADMAP.md.
