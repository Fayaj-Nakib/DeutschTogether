# Production preflight and release decision: 27 December 2026

Release: migrations **00049–00051**, the release step `apply_a1_wording_corrections()` (run with
the existing review script), and the interactive-teaching frontend. Release-candidate commits:
see section 1.

Nothing in this preflight changed production. It took one read-only backup (pg_dump) and ran
read-only queries (`db query --read-only`, `migration list`). Migrations, the release step and all
tests ran on local or air-gapped copies only. No push, deploy, DNS or hosting change.

## 1. Decision

**NO-GO for production deployment today.** **GO to start the production procedure (section 7)**
once both open items below are closed. Everything that can be verified without a listener and
without your authorization is verified.

| Gate | Status |
|---|---|
| Release-candidate commits (local branch `release/2026-12-27-rc`, **not pushed**) | `a623147` code, migrations, tests and config; `3a909ad` documentation; then a documentation-only commit recording these results (see `git log`). Base: `70b5a8b` (= origin/main) |
| Full regression on the exact release candidate (`3a909ad`) | **Pass.** Section 11 |
| Fresh production backup (27 Dec) | **Done and checked** (section 3) |
| Isolated restore + migration + release rehearsal on that backup | **Done: all checks passed** (sections 4–5) |
| Frontend/database compatibility, all three pairings | **Verified** (section 6) |
| **Audible pronunciation check** (30 letters, 0–20) | **OPEN.** This PC has no German voice; nobody has listened yet. Procedure ready: docs/PRONUNCIATION_VERIFICATION_CHECKLIST.md |
| **Your explicit production authorization** | **OPEN** |

## 2. Production state found (read-only, 26 Dec 2026 19:51 UTC)

**Correction to earlier documents.** RELEASE_READINESS_2026-12-26.md section 11 expected the
original six lessons in production. That is no longer true: the 00046/00047 curriculum release
has already been applied in production.

| Item | Production |
|---|---|
| Project | DeutschTogether (linked project; `ACTIVE_HEALTHY`), Postgres 17.12 |
| Migration history | 47 rows, latest **00048**; `migration list` shows exactly **00049, 00050, 00051** pending |
| Curriculum | 18 modules, 60 lessons, **371** exercises, 230 vocabulary, 27 competencies, 21 prerequisites, 16 grammar patterns, 8 assessments, **45** questions, 44 resources |
| Not yet applied | No `exercise_prompt_aliases` table; 19 exercise and 5 question prompts start "Komplettiere: " |
| Learner rows | 7 auth users / 7 identities, 6 enrollments, 1 lesson_progress, 26 exercise_attempts, 14 flashcards, 13 flashcard_reviews, 2 assessment_attempts (1 graded, 1 in progress), 3 assessment_answers |
| Integrity | 0 duplicate (lesson, type, prompt); 0 orphaned exercise attempts |
| Activity since the 24 Dec backup | Yes: 1 flashcard, 1 assessment attempt, 3 answers. **The 24 Dec backup is stale** and must not be used for recovery of current data |

The counts were identical before and after the dump (19:51 and 19:56 UTC), so the backup is a
consistent snapshot.

## 3. Fresh backup: 27 Dec 2026 (local time; 19:52–19:56 UTC)

- **Location:** `C:\Users\KHAN GADGET\DeutschTogether-backups\preflight-2026-12-27\`.
  - Private folder outside the repository.
  - Inheritance removed; full control for the current Windows user only.
- **Method:** Supabase CLI 3.7.0, `db dump --remote`, using the CLI's temporary login role. Read-only
  pg_dump; no password stored.

| File | Command | Size | SHA-256 (prefix) |
|---|---|---|---|
| roles.sql | `--role-only` | 297 B | 25873cec56a2cc65… |
| schema.sql | (default) | 927,262 B | 33fa59ac748450ee… |
| managed-schema-review.sql | `--schema auth,storage` | 169,422 B | 27d1e6234f67360c… |
| data.sql | `--data-only --use-copy` | 525,529 B | 1d72ba6028c1c0c8… |
| migration-history.sql | `--data-only --schema supabase_migrations` | 1,130,030 B | 7d7a49df5237f856… |

Full hashes are in `SHA256SUMS.txt` next to the files; per-table row counts are in `copy-counts.txt`.

**Integrity:**
- data.sql covers **79 tables**: 44 public, 26 auth, 9 storage.
- Every table's row count equals the live count, including all learner tables.
- managed-schema-review.sql contains the custom `on_auth_user_created` trigger.
- One expected pg_dump warning: a circular foreign key on `courses`. It is handled by restoring with
  `session_replication_role = replica`.

**Not covered by a database dump** (unchanged by this release):
- hosted Auth, SMTP and redirect settings;
- Edge Function secrets;
- Netlify settings.

Storage has 0 objects.

## 4. Isolated restore

**Environment:**
- `supabase/postgres:17.12.0.010`, the same engine as production.
- `--network none`: the container had no network interface and could not reach production.
- Backup and repository mounted **read-only**.
- Script: scratchpad `restore.sh`, summarized here.

**Order:**
1. Drop the image's placeholder auth/storage schemas.
2. roles.sql.
3. managed-schema-review.sql, without the trigger.
4. schema.sql.
5. `on_auth_user_created`.
6. data.sql, as replica.
7. CLI history tables, then migration-history.sql.

All steps ran with `ON_ERROR_STOP=1`, exit 0.

**Two restore pitfalls found and fixed.** These are restore mechanics, not production problems:
1. **Placeholder tables.** The image ships older auth tables, so `CREATE TABLE IF NOT EXISTS` from
   the dump silently kept the old definitions. Fixed by dropping the image's auth/storage schemas
   first.
2. **Default privileges.** The image's default privileges are broader than production's. Restored
   functions picked up extra EXECUTE grants (for example anon on `apply_curriculum_transition()`), and
   the release's own assertions caught it. Production was checked read-only and has no such grants.

   Fixed by starting objects owner-only while schema.sql runs: the dump's own GRANTs then rebuild
   production's ACLs exactly, and production's default privileges are put back afterwards. The
   23 Dec readiness document already warned about this; **any real restore must do the same**.

**Fidelity of the restored copy:**

| Check | Result |
|---|---|
| Row counts, all 79 dumped tables | Identical to the dump |
| Inventory query (counts, latest migration, attempts) | Identical to production |
| Function ACLs, table ACLs + RLS flags, 97 policies, default ACLs (public) | Identical, except 3 trigger-only functions whose ACL is `NULL` in production and the equivalent explicit default (PUBLIC + owner) in the copy |
| `on_auth_user_created` on auth.users | Present |
| Not restored | `auth.schema_migrations`, `storage.migrations` (CLI data dumps exclude these service tables). Auth/Storage services themselves were not run |

## 5. Rehearsal on the restored copy

### 5.1 Migrations and release step

| Step | Result |
|---|---|
| Apply 00049, 00050, 00051 as **non-superuser `postgres`**, one transaction each (like `db push`) | Exit 0 each; 2 s, 1 s, 1 s |
| Effect of the migrations alone | **0** learner rows changed; **0** content rows changed |
| Release step, run A, ending in **ROLLBACK** (`reconcile_review.psql`) | "Checks passed"; after ROLLBACK, **0** rows changed anywhere |
| Release step, run B, ending in **COMMIT** | Checks passed; about 2–3 s; **0** learner rows missing or changed (31 learner relations, 1,618 rows fingerprinted before) |
| Content after run B | 18 / 60 / **372** / 230 / 27 / 21 / 16 / 8, **47** questions: equal to the local release candidate |
| Content after run B, compared with local, by natural key, ignoring ids and timestamps | Identical. Only environment UUIDs differ (`cefr_level_id`, `language_id`, flashcard `vocabulary_ids`, which map to the same words). Module 7 stays **published**, as production had it before the release (an existing production setting, preserved) |
| Runs C and D, COMMIT again (idempotency) | Checks passed; content values unchanged; only `updated_at` is touched on 46 exercises, 28 lessons, 7 grammar patterns and 1 module. Prompt aliases: **20 after one run** (re-checked on a second fresh restore), 40 after a re-run, then stable. A re-run briefly restores the 00046 wording before the wording step reapplies it, so both texts are kept per exercise; the count is bounded |

### 5.2 Identity and learner records

| Check | Result |
|---|---|
| Pre-release exercise ids still present | **371 / 371**, same lesson and type |
| Renamed prompts | 20; all 20 have alias rows (20 rows after one run; 40 after re-runs: old and new text) |
| New exercises | 1 (from 00049) |
| Duplicate (lesson, type, prompt) | 0 |
| Assessment questions | 45 / 45 ids kept, same assessment and slot; 5 prompts reworded; 2 new questions |
| Orphaned exercise attempts / answers / flashcards | 0 / 0 / 0 |
| "Komplettiere: " prompts left | 0 (19 now "Ergänze: ") |

### 5.3 Grading and tamper protection (00051)

These checks ran as a new rehearsal learner with role `authenticated` and RLS active, then rolled back.

| Test | Result |
|---|---|
| T0: learner can see other learners' attempts | 0 visible: pass |
| T1: insert an attempt as "graded", score 999 | Forced to in_progress with null scores: pass |
| T2: forged answer scores (wrong answer claims 999; right answer claims 0; self-rating 99) | Recomputed to 0 and 2; self-rating clamped to 10 and labelled `self`: pass |
| T3: answer to another assessment's question | Rejected: "question does not belong to this attempt's assessment": pass |
| T4: submit claiming 5000/1 | Server totals: auto 2/10, total 12/35: pass |
| T5: re-submit, reopen, change the total, edit an answer after submission | No-op; answer edit rejected ("already been submitted"): pass |
| T6: retake using the **current production frontend's** submit shape | Graded by the server; both graded attempts kept: pass |
| Emergency switch-off: drop the two 00051 triggers | App falls back to pre-00051 behaviour (client totals stored, `auto_score` null). Rolled back; triggers intact |

**Finding (low):** an **admin's** own attempts take the documented admin manual-review path, so
their scores are not recomputed. Production's one in-progress attempt belongs to the single admin,
and finalizing it in the copy stored the values sent. Non-admin learners are always server-graded.
This is acceptable because admins are trusted. It is recorded so nobody mistakes it for a defect.

## 6. Compatibility and the safest order

| Frontend | Database | Evidence | Result |
|---|---|---|---|
| Current production frontend | Current production DB | Live today. The 26 Dec full E2E at commit 70b5a8b ran against the same schema and content | Works (status quo) |
| **Current production frontend** (commit 70b5a8b, built locally) | **Migrated DB, after the release step** (local, = rehearsed production end state) | That commit's own E2E suite (desktop + mobile), 27 Dec: **81 passed, 4 failed, 1 skipped**. All 4 failures are the same test step waiting for a field labelled "Your answer: Komplettiere…", which the release renames to "Ergänze…". With only that label changed in the test, **4 / 4 pass**, including assessment submit, server grading and the results-view axe scan | **Works.** The only differences are wording and the missing grids (below) |
| New frontend (release candidate) | Migrated DB | Full E2E on `3a909ad` (section 11): 103 passed, 0 failed, 3 skipped (desktop runs of mobile-only tests) | **Works** |
| New frontend | **Un-migrated** DB (wrong order) | Code review: every attempt query is `select *`, and `auto_max_score` missing falls back to the old text; the matrix is opt-in through content, so it is simply absent | Degrades safely. Not the intended order |

**Temporary presentation differences between the release step and the frontend deploy:**
- The old frontend shows the new Unit 0 text ("Tap any letter to hear its German name…") but **no
  alphabet or number grid**, because it ignores `content.interactive`.
- Its Progress page shows the old score wording.
- The mobile nav keeps its old translucency.

Keep this window short: minutes, not days.

**Safest order (and why):**
1. Backup.
2. Migrations.
3. Release step.
4. Frontend.

Rationale:
- The migrations are additive and the old frontend works on them.
- The frontend must come after the release step, or learners see no grids.
- It must not come first: Netlify deploys on push, so push only after step 3.

## 7. Exact production procedure (for you to run, after approval)

Run from the repository root at the release commit. Stop at any unexpected output.

1. **Freeze.** No curriculum edits by admins during the window. Note the start time.
2. **Fresh backup.** Make a new private folder, for example `…\DeutschTogether-backups\release-YYYY-MM-DD`:
   ```sh
   npx supabase db dump --remote --role-only -f "<dir>/roles.sql"
   npx supabase db dump --remote -f "<dir>/schema.sql"
   npx supabase db dump --remote --schema auth,storage -f "<dir>/managed-schema-review.sql"
   npx supabase db dump --remote --data-only --use-copy -f "<dir>/data.sql"
   npx supabase db dump --remote --data-only --schema supabase_migrations -f "<dir>/migration-history.sql"
   npx supabase db query --remote --read-only -f <appendix A saved as a file>
   ```
   - Check that data.sql's per-table counts equal the inventory output.
   - Keep the inventory output: it is the pre-release record for the acceptance checklist.
3. **Confirm pending migrations:**
   ```sh
   npx supabase migration list --remote          # only 00049, 00050, 00051 pending
   npx supabase db push --remote --dry-run       # lists exactly those three
   ```
4. **Apply migrations:** `npx supabase db push --remote`. Never use `--include-seed`,
   `--include-all`, reset or history repair. Expect a few seconds.
5. **Release step.** In an *interactive* psql session as `postgres` (Dashboard → Connect → Session
   pooler connection string; let psql prompt for the password, never put it on the command line):
   ```psql
   \i supabase/verification/reconcile_review.psql
   ```
   - Read the output and wait for "Checks passed".
   - Then type `COMMIT;`. On anything unexpected, type `ROLLBACK;` (rehearsed: changes nothing).
   - Writes are blocked for the few seconds the transaction holds its locks.
6. **Post-check (read-only).** Run appendix A again. Expected:
   - 18/60/372/230/27/21/16/8 and 47 questions;
   - 0 "Komplettiere: " prompts;
   - 20 prompt aliases (40 only if the release step was run more than once);
   - learner counts as in step 2.
7. **Deploy the frontend.** The release candidate is on the local branch `release/2026-12-27-rc`
   (deliberately not `main`, so an accidental push cannot deploy it early):
   ```sh
   git switch main
   git merge --ff-only release/2026-12-27-rc
   git push origin main          # Netlify builds and publishes
   ```
   Confirm the deploy's commit equals the release commit.
8. **Acceptance.** Work through docs/PRODUCTION_ACCEPTANCE_CHECKLIST.md with acceptance accounts
   only.

## 8. Rollback

| When | Action | Tested |
|---|---|---|
| Step 4 fails | Each file is its own transaction; a failed file is not recorded. Earlier files are additive and compatible with the old frontend. Stop and investigate | Partly: each file applied cleanly in the rehearsal |
| Step 5 before COMMIT | `ROLLBACK;` | Yes: 0 rows changed |
| After COMMIT | Do not revert content: learners may already use it. Forward-fix with a new migration. Learner rows are untouched by the release | Learner preservation: yes |
| Frontend problem | Netlify → Deploys → previous deploy → Publish deploy. The previous frontend works on the migrated DB | Yes (section 6, row 2) |
| Grading problem | Emergency: drop `trg_grade_assessment_answer` and `trg_finalize_assessment_attempt`. Make it permanent through a new migration (append-only rule) | Yes (5.3) |
| Data loss or corruption | Full restore from the step-2 backup, under separate authorization. It loses activity after the backup, so reconcile first | Restore procedure rehearsed (section 4) |

## 9. Remaining risks

| Risk | Severity | Note |
|---|---|---|
| Pronunciation not heard by anyone | **Blocking** (your gate) | Procedure and setup ready |
| Admin attempts not server-recomputed | Low | By design (5.3) |
| Answer keys readable by signed-in learners | Low, accepted | Deferred by your decision |
| `connect-src` allows `*.supabase.co` | Low | Narrow it to the project host later |
| Rehearsal restored the database only (no Auth/PostgREST services) | Low | Auth rows, trigger and grants verified at database level; the app path is covered by local E2E |
| Learner activity between backup and release | Low | Step 2 takes a fresh backup within the window |
| Which commit production currently serves is not known here | Low | Check Netlify before step 7 |
| Re-running the release step bumps `updated_at` | Cosmetic | Content values unchanged |
| Native-speaker review backlog (5 items, all low; section 10) | Low | Not blockers |

## 10. Linguistic items reviewed (no changes)

Each item was checked for *materially inaccurate beginner instruction*. None is, so all stay in
the native-speaker backlog and nothing was changed.

| Item | Severity | Reason |
|---|---|---|
| New example sentences (00049 appendix, 00050 texts) | Low | No known error; a native-speaker read-through is still advised |
| "Esszett" accepted as an answer | Low | Grading tolerance only; feedback and display teach "Eszett" |
| Phone-number grouping wording | Low | Presented as a convention, not a rule |
| Unit 2 *weil* clause | Low | Grammatically correct; a question of A1 load, not accuracy |
| "Erfahrung als Krankenschwester" | Low | Natural German; the vocabulary card already explains the official title |

## 11. Verification of the release candidate (commit `3a909ad`, clean tree)

| Check | Result |
|---|---|
| `npx supabase db reset --local` (all 50 migrations + seed) | OK; 00051 latest; 372 exercises, 47 questions, 20 prompt aliases |
| `node scripts/test-curriculum-reconciliation.mjs` (straight after a reset) | 4 scenarios PASS (parity, all ids, learner records, repeat execution, prompt rename); rollback PASS |
| `node scripts/test-release-gate.mjs` | 5 bad cases blocked and rolled back; gate PASS |
| `npm run test` (unit + integration incl. RLS) | **229 passed, 35 files** |
| ESLint / build / `npm audit` (all and `--omit=dev`) | Clean / 20 static pages / 0 vulnerabilities |
| Generated migrations 00046, 00047, 00049, 00050 regenerated | Byte-identical |
| Secret scan of all changes | No keys, tokens, connection strings or project identifiers |
| **Full E2E**: desktop + mobile, production headers (`NETLIFY_HEADERS=1`), `E2E_EXPECT_CSP=1` | **103 passed, 0 failed, 3 skipped**: the desktop runs of 3 mobile-only tests (hosting badge, nav light, nav dark). 13.3 min |
| Notification-related specs (accessibility, assessments, foundations-recovery, stabilization) × 3 | **81 passed, 0 failed**, 9 skipped (the same mobile-only tests on desktop). No flakiness; no assertion weakened |
| Mobile nav fix (both themes) | Background alpha ≥ 0.95 asserted; axe clean inside the nav; measured bleed-through of page text ≈ 1.1 : 1 (light 241 vs 254, dark 34 vs 24, 8-bit values) |

Order note: the reconciliation harness requires a freshly reset database. Run straight after
`npm run test`, it correctly refuses ("Remove test fixtures with a local reset"). It was then run
after a second reset, as documented in TESTING.md.

## 12. Acceptance results

To be filled in after the production release.

## Appendix A: read-only inventory query

```sql
select current_setting('server_version') as ver, now() as captured_at,
 (select count(*) from supabase_migrations.schema_migrations) as migrations,
 (select max(version) from supabase_migrations.schema_migrations) as latest_migration,
 (select count(*) from public.modules) as modules, (select count(*) from public.lessons) as lessons,
 (select count(*) from public.exercises) as exercises, (select count(*) from public.vocabulary) as vocabulary,
 (select count(*) from public.competencies) as competencies, (select count(*) from public.competency_prerequisites) as prerequisites,
 (select count(*) from public.grammar_patterns) as grammar, (select count(*) from public.assessments) as assessments,
 (select count(*) from public.assessment_questions) as questions,
 (select count(*) from public.exercises where prompt like 'Komplettiere: %') as komplettiere,
 (select case when to_regclass('public.exercise_prompt_aliases') is null then null else (xpath('/row/c/text()', query_to_xml('select count(*) as c from public.exercise_prompt_aliases', false, true, '')))[1]::text::int end) as prompt_aliases,
 (select count(*) from auth.users) as auth_users, (select count(*) from public.enrollments) as enrollments,
 (select count(*) from public.lesson_progress) as lesson_progress, (select count(*) from public.exercise_attempts) as exercise_attempts,
 (select count(*) from public.flashcards) as flashcards, (select count(*) from public.flashcard_reviews) as flashcard_reviews,
 (select count(*) from public.assessment_attempts) as assessment_attempts, (select count(*) from public.assessment_answers) as assessment_answers;
```
