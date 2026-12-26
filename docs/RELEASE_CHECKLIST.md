# Curriculum release checklist

Use [the current release procedure](./RELEASE_READINESS_2026-12-23.md) for commands, backup coverage, restoration, transaction boundaries,
rollback, expected counts, final tests and remaining limitations. Earlier 00041/00042 release
instructions and 34-lesson acceptance counts are superseded.

## Local gates

- [x] Complete working-tree review, including generated curriculum and migration ordering.
- [x] Clean reset; four recovery fixtures and release-gate rejection/rollback tests.
- [x] Complete unit/integration suite, including RLS and API EXECUTE restrictions (30 files, 190 tests).
- [x] Second clean reset; lint, fresh static production build (20/20 pages), full desktop/mobile E2E suite (83 passed, 1 skipped, 2 mobile failures resolved/rerun 10/10 — see release report).
- [x] Reconciled documentation, meaningful local commits and clean working tree.

## External gates — explicit deployment approval required

- [x] Verified project identity, hosted migration history (`00048`), schema parity, and content drift (read-only preflight, 2026-12-26).
- [x] Complete private DB backup and successful isolated Postgres 17.12 restoration rehearsal (non-superuser `postgres` dry run of `reconcile_review.psql` passed and rolled back). Take a fresh dump if new activity occurs before the window, and record Auth/SMTP/Netlify UI settings separately.
- [x] Migrations through `00048` already applied on production (confirmed read-only; no pending DDL push).
- [ ] Interactive reconciliation; acceptance and preservation pass BEFORE separate COMMIT.
- [ ] Post-commit acceptance, approved push/build and non-admin smoke check.
- [ ] Actual-device audio and hosted mobile badge check.

No external gate is implied complete by local test success.
