# Curriculum release readiness — 23 December 2026

This is the release procedure for the local recovery/Unit 0 implementation. It supersedes
older deployment commands and test totals. No push, remote migration, production data change,
hosting change or DNS change is authorized or performed by this report.

## Expected curriculum

18 published units (0–17), 60 published lessons (58 core, two optional stretch), 371 published
exercises, 230 shared vocabulary rows, 27 competencies, 21 prerequisites, 16 grammar patterns,
eight assessments. The original redesigned Units 1–17 baseline was 34 lessons/187 exercises.
See [the pedagogical audit](./CURRICULUM_RECOVERY_2026-12-23.md) for coverage and limitations.

## Local release gates

The first final E2E run exposed a save/navigation race and was stopped after the failure.
Lesson feedback previously appeared before queued retention writes completed. The correction
awaits persistence before feedback and advancement, shows saving/error states, and guards duplicate
submission. Its regression deliberately delays flashcard insertion before immediate navigation.
All complete-suite totals below refer to the subsequent clean verification of the corrected source.

Final verification on 24 December 2026 used local Supabase only (after clearing a stale
`test-results/` directory from an earlier run and serving the fresh `out/` export on port
`3418` because a pre-existing process held `3417`). The complete unit/integration suite passed
**190 tests in 30 files** (106.28 seconds) after a clean local reset. This includes RLS,
foundations planning, the two new persistence/retry unit tests in `exercise-runner.test.js`,
and denial of operator-function EXECUTE to `anon`, `authenticated` and `service_role`
(12 RPC checks across all four maintenance functions).
All **four recovery fixtures passed**, including the original six-published-lesson database,
partial transition, redesigned database and interrupted expansion. Full canonical content,
existing IDs, learner records and repeat execution were checked.

The interactive release script passed its rollback rehearsal. All **three negative cases**
(missing exercise, unwanted EXECUTE grant, changed preserved row) stopped and rolled back.
Read-only acceptance queries confirmed 18 published units (0–17), 60 lessons, 371 published
exercises, 230 shared vocabulary rows, 27 competencies, 21 prerequisites, 16 grammar patterns,
eight assessments, zero unpublished lessons/exercises, zero empty lessons, zero broken
embedded vocabulary references, and `false` across all six printed Data-API-role checks
(plus all 12 strict assertions in `curriculum_assertions.sql`).
A second clean reset, ESLint (0 errors, 0 warnings), and fresh production static export passed
(20/20 static pages, zero server-only routes).

Full Chromium desktop/mobile E2E run against that fresh static export: **83 passed, 1 skipped
(intentional desktop skip for the mobile hosting-badge check), 2 failed** on `mobile-viewport`
(10.2 minutes). All 43 desktop tests passed.
- `mobile-nav.spec.js:32` failed strict-mode heading matching because the new unit-grouped
  vocabulary view added `<h2>Unit 12: Everyday needs and health-related vocabulary</h2>`
  alongside `<h1>Vocabulary</h1>`. Fixed by using `{ name: "Vocabulary", exact: true }`.
- `theme-pwa.spec.js:45` timed out waiting for `/_next/static/*.js` in the shell cache right
  after `unregister()` + `reload()` (a timing race where `clients.claim()` can run after the
  initial script fetches finish loading).
Targeted rerun of both `mobile-nav.spec.js` and `theme-pwa.spec.js` across both desktop and
mobile passed **10/10** (56.8 seconds). This is a full run plus a targeted rerun, not a claimed
second full green run.

The four recovery fixtures also execute the same preservation and acceptance SQL used by the
production review script. The separate release-gate regression deliberately removes content,
grants unwanted EXECUTE, and changes a preserved row: each must fail and roll back.
Local implementation commits are created on the current branch immediately after this report
update; nothing has been pushed.

## Backup and restoration gate — required before deployment

A repository checkout or a data-only dump is not a complete production backup. Before any remote
migration, record the project reference, database/server/CLI versions, capture time, latest
migration, source release commit, row counts and storage usage. Use a private directory outside
this repository and hosting output. Restrict access; never paste dumps or credentials into logs.

With the verified CLI 3.7.0, after approval and substituting the verified project reference and
private backup paths:

```sh
npx supabase db dump --remote=APPROVED_PROJECT_REF --role-only --file=PRIVATE_BACKUP/roles.sql
npx supabase db dump --remote=APPROVED_PROJECT_REF --file=PRIVATE_BACKUP/schema.sql
npx supabase db dump --remote=APPROVED_PROJECT_REF --data-only --use-copy --file=PRIVATE_BACKUP/data.sql
```

Inspect the dump's actual table coverage and errors, not just exit status or file size. Inventory
all public tables, auth users/identities and other required auth data, storage metadata, custom
schemas, extensions, grants/default privileges, RLS/policies, functions, triggers, sequences and
migration history. In particular preserve `supabase_migrations.schema_migrations` and the custom
`auth.users` trigger `on_auth_user_created` calling `public.handle_new_user()`. Capture custom
auth/storage DDL separately if filtered by the CLI. Use the matching PostgreSQL client's
`pg_dump --schema-only --schema=auth --schema=storage` and a migration-history export through a
private libpq service definition, reviewing which custom objects to restore. Do not overwrite
managed Supabase schemas with that supplemental schema dump indiscriminately.

For example, with the verified production connection stored privately as the libpq service
`approved_backup`, the supplemental commands are:

```sh
pg_dump --dbname=service=approved_backup --schema-only --schema=auth --schema=storage --file=PRIVATE_BACKUP/managed-schema-review.sql
pg_dump --dbname=service=approved_backup --data-only --schema=supabase_migrations --file=PRIVATE_BACKUP/migration-history.sql
```

Record any inaccessible managed object and resolve whether it is needed before accepting the
backup. Keep schema/role changes paused across the dump set. These are documented commands,
not commands executed against production during this review.

Supabase's [logical restore guide](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)
requires separate handling of migration history and custom auth/storage objects. Its
[self-hosted restore guidance](https://supabase.com/docs/guides/self-hosting/restore-from-platform)
also calls out filtered objects and differences in target default privileges. The project must
verify those objects explicitly; an apparently successful restore is insufficient.

Separately inventory and securely preserve hosted Auth/provider/SMTP/redirect settings, function
secrets and versions, hosting environment/build configuration and current frontend artifact.
If Storage is used, export the actual object files as well as their metadata: database backups
do not include those files. Do not assume a downloadable Free-plan backup exists. See
[Supabase's backup scope](https://supabase.com/docs/guides/platform/backups).

Rehearse restoration to an isolated compatible Supabase environment with outbound email disabled
and no production integrations. Review role mappings and revoke overly broad target default grants
before importing; restore approved custom roles, schema, then data using `psql -X` with
`ON_ERROR_STOP=1`. Restore supplemental custom triggers/policies, migration history, required
storage files and configuration explicitly. Use the provider's supported restore sequence; do
not solve restore errors by disabling production constraints or broadening grants. Never replay
seed.sql over restored learner data.

Compare restored IDs and full learner records to the backup, check sequences and constraints,
verify grants/RLS and auth provisioning, and run the recovery rehearsal on that restored copy.
Record the restore log, timing and comparison results. A missing table, required secret/object,
or untested restore blocks deployment. No production backup or production-derived restore has
been performed in this local-only work; the four fixtures are not a substitute for that gate.

## Approved deployment sequence

1. Obtain explicit approval for the release and the verified production project. Complete the
   backup/restore gate. Check for hosted schema/content drift and freeze concurrent curriculum
   authoring during the release window. Do not push the frontend yet: integrations may deploy
   Supabase and Netlify concurrently.
2. Review and apply pending migrations through 00048, in order:

   ```sh
   npx supabase migration list --remote=APPROVED_PROJECT_REF
   npx supabase db push --remote=APPROVED_PROJECT_REF --dry-run --skip-vault
   npx supabase db push --remote=APPROVED_PROJECT_REF --skip-vault
   ```

   Never use `--include-seed`, reset, or force migration-history repair. Confirm the pending list
   matches the approved release. 00044 replaces a legacy function; 00045 permits Unit 0 and
   defines its seed helper; 00046/00047 define operator recovery functions; 00048 adds the
   planning/optional columns. **00047 references the 00048 column at execution time**, so do
   not invoke it between migrations. Migration application and content recovery are separate
   transactions; a failed content transaction does not uninstall already-applied migrations.
3. In a short maintenance window, open an interactive operator `psql -X` session with a private
   service definition pointing at the approved project. From the repository root, open it with
   `psql -X "service=approved_release"` (the privately configured service must be verified first),
   then run:

   ```psql
   \i supabase/verification/reconcile_review.psql
   ```

   The script begins one transaction, locks content and preserved account/learner tables,
   snapshots rows in temporary tables, invokes **reconcile_a1_curriculum() then
   apply_a1_pedagogy_updates()**, executes the acceptance queries, enforces exact canonical
   counts/publication/references/permissions, and checks preservation. It contains **no COMMIT**.
   Writes may wait during this window; reads remain available. Lock timeout is 5 seconds,
   each statement timeout 120 seconds and idle transaction expiry five minutes.
   Confirm during the isolated restore drill that the hosted operator role has privilege to
   execute `LOCK TABLE auth.users, auth.identities IN SHARE ROW EXCLUSIVE MODE`; if restricted
   on a non-superuser role, adjust the rehearsal script deliberately before the window rather
   than skipping preservation checks.
4. Inspect every acceptance result and the final checks-passed message in that same session.
   Unknown extra A1 content fails the strict count gate: roll back and prepare a separately
   reviewed acceptance plan; do not delete extras or relax checks to make a run green.
   On any error, missing result, disconnect or timeout, do not claim success. Run `ROLLBACK;`
   if still connected. A disconnected open transaction rolls back automatically.
   Only after all results are accepted, issue **`COMMIT;` as a separate command**. Record
   its successful response. A noninteractive `psql -f` execution of the review script does
   not deploy content: it disconnects without committing.
5. Rerun `\i supabase/verification/curriculum_acceptance.sql` after commit in that session.
   Only then push the approved local
   commits/deploy the static frontend with the existing production environment. The fresh
   local `out/` used for tests points to local Supabase and must not be uploaded to production.
   The host must rebuild this source using its existing verified production configuration.
6. With an authorized non-admin account, check existing enrollment/progress/cards, Unit 0 and
   the reversible skip, all units, grammar, competency data and eight assessments. Verify
   audio on actual devices and the real hosting badge at 320/390px. Do not run destructive
   integration/E2E suites against production or change hosting settings as part of this release.

## Preflight update — 26 December 2026

- **Service-worker timing race fixed** in `tests/e2e/theme-pwa.spec.js` (reloads once
  `navigator.serviceWorker.controller` is active; no assertions weakened).
- **Full desktop/mobile E2E suite**: **85 passed, 1 skipped** (intentional desktop skip for
  mobile hosting-badge test), **0 failed** (11.2 minutes, fresh static export on port `3418`).
- **Supabase CLI `3.7.0`** flags verified for `migration list`, `db push`, `db dump`, `db query`,
  `inspect`, and `functions deploy`.
- **Read-only production inspection** (`arzahyunbjyesmduboea`, Postgres **17.12**, vs local
  Postgres **15**): **all 47 migrations through `00048` are already applied** (no pending DDL
  push), **44/44 public tables have RLS**, **358/358 columns**, **97/97 policies**,
  **114/114 indexes**, and **212/212 constraints** match local with zero drift. Production has
  68 public functions vs 67 local; the single extra is platform-managed `rls_auto_enable()`.
  `delete-account` v3 and `send-beta-invitation` v3 are `ACTIVE` (`verify_jwt: true`).
  `on_auth_user_created` (`handle_new_user`) is present on `auth.users`. Storage has 0 buckets
  and 0 objects. Content matches the `original-six` baseline exactly (1 course
  `"A1 Foundations - 16-Week Plan"`, 16 modules, 6 lessons, 63 exercises, 73 shared vocab,
  2 assessments / 11 questions, 20 resources, 0 competencies/prerequisites/grammar patterns).
  Live learner rows: 6 enrollments, 1 `lesson_progress`, 26 `exercise_attempts`, 13 `flashcards`,
  13 `flashcard_reviews`, 1 `assessment_attempt`, 0 `assessment_answers`.
- **Operator permissions**: `postgres` (`rolsuper = false`) has
  `SELECT/INSERT/UPDATE/DELETE/TRUNCATE` on `auth.users`, `auth.identities`, and all 44 `public`
  tables; all 4 maintenance functions deny `EXECUTE` to `anon`, `authenticated`, and
  `service_role` and allow `postgres`.
- **Private backup & isolated Postgres 17.12 restore rehearsal**: private dump captured outside
  the repo at `C:\Users\KHAN GADGET\DeutschTogether-backups\preflight-2026-12-24` (ACL restricted
  to current user): `roles.sql`, `schema.sql`, `data.sql` (all 44 `public`, 26 `auth`, and
  9 `storage` tables; circular FK warning on `courses` noted), `migration-history.sql`, and
  `managed-schema-review.sql` (includes `on_auth_user_created`). Restored cleanly with
  `ON_ERROR_STOP=1` into an air-gapped (`--network none`) `supabase/postgres:17.12.0.010`
  container in order: `roles.sql` → `managed-schema-review.sql` (without `on_auth_user_created`)
  → `schema.sql` → `on_auth_user_created` → `data.sql` → `migration-history.sql`. Running
  `supabase/verification/reconcile_review.psql` as non-superuser `postgres` succeeded on all
  46 locked relations, reconciled to **18/60/371/230/27/21/16/8** with **0** unpublished/empty/
  broken refs, **6/6** `false` Data-API EXECUTE checks, byte-for-byte preservation of all real
  learner rows, and clean `ROLLBACK`. Container removed immediately afterward.

## Rollback and recovery

Before content commit: `ROLLBACK;` restores the content and temporary snapshots disappear.
After commit: roll back the frontend artifact if needed, keep the expanded rows and learner
history, and make a tested additive forward correction. Never revert applied migrations or
delete new content referenced by learners. A full restore after new learner activity risks
losing that activity; first stop writes under separate incident authorization, preserve a fresh
incident backup, restore the older backup into an isolated target and reconcile post-backup
activity. Any production replacement requires an independently reviewed recovery plan and
explicit approval. Append-only migration discipline does not mean database failures are impossible.

## Remaining limitations

Hosted Auth/SMTP/redirect settings, Edge Function secrets/versions, and Netlify build/env
settings were not exported by the database dump and must be recorded from the dashboards before
any future full-project migration. A fresh copy of the backup should be taken immediately before
the maintenance window if learner activity occurs after the 24 December dump.
Because `sw.js` registers in a client `useEffect`, a user's very first page view loads before
the worker controls the tab; offline shell caching activates on subsequent controlled loads.
Browser synthesis depends on device voices; no automatic pronunciation grading or human German
teacher validation is claimed. The local badge is a size-specific simulation (170×48px).
Speaking/writing self-assessment and 60 lessons do not certify A1 proficiency. No paid service
or hosting change is introduced.
