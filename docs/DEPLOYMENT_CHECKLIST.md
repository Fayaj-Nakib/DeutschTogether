# Deployment Checklist

A checkable companion to `docs/DEPLOYMENT.md`, which has the full narrative and the reasoning
behind each item (including what's been verified against Supabase's current docs and what
hasn't). This file is for running through at deploy time without re-reading the whole document;
follow the cross-references back to DEPLOYMENT.md for *why* an item matters before checking it off
blind, especially the first time through.

**As of 2026-12-19:** per the user, Step 1 (production Supabase project, Sydney, free tier) is
done, and it's connected to GitHub with automatic migration/function deployment on push to `main`
-- checked below. Every other box is still unchecked: no static host, SMTP provider, disposable
staging project, or DNS record has been created, and this assistant has not independently queried
or modified the production project in any pass.

## A. Production auth, email, and invitation configuration requirements

(DEPLOYMENT.md Step 1b, Step 4, Step 5's Site URL/Redirect URLs note)

- [ ] Custom SMTP provider configured under Authentication > Emails > SMTP Settings (Step 1b) --
      the built-in sender's 2-emails/hour limit is not enough for even a quiet beta launch.
- [ ] That provider's link/click-tracking is disabled specifically for the auth email templates --
      a tracking rewrite can break Supabase's one-time confirmation/recovery link.
- [ ] Supabase Auth **Site URL** set to the deployed production domain (Step 5).
- [ ] Supabase Auth **Redirect URLs** includes the production domain itself and
      `<production-domain>/reset-password` (Step 5) -- without the second, password-reset emails
      link back to `localhost`.
- [ ] A `beta_invitations` row exists for the first real user, inserted by hand via the Supabase
      SQL editor (Step 4) -- signup is rejected with no exception for the first account otherwise.
- [ ] That first user has signed up, then been promoted to admin via the SQL editor (Step 4) --
      there is no self-service admin path (AGENTS.md rule 3), by design.
- [ ] After that, every further invitation goes through the app's own Admin > Invitations tab, not
      the SQL editor again.
- [ ] Signup email confirmation and the forgot-password/reset-password flow
      (`src/app/forgot-password/page.js`, `src/app/reset-password/page.js`) have each been
      exercised end to end against the **hosted** project (staging counts; local does not) at
      least once before relying on them in production -- a hosted Auth instance has a different
      network path and email behavior than the local CLI stack these flows were built against.

## B. Deployment steps

(Full detail and rationale: DEPLOYMENT.md Steps 1-5 and its "Automated deployment architecture"
section)

- [x] Step 1: Supabase project created (free tier, Sydney), connected to GitHub with automatic
      deploy on push to `main` -- per the user, 2026-12-19.
- [ ] Verify `00016_explicit_api_grants.sql` has actually applied on the production project (check
      Database > Migrations in the dashboard, or query `information_schema.role_table_grants`) --
      it's essential, not optional, under the automatic-deploy architecture (see DEPLOYMENT.md).
- [ ] Verify `delete-account` shows up under Edge Functions on the production project (confirms
      `[functions.delete-account]` in `supabase/config.toml` was picked up by the automatic
      deploy) -- do this with a dashboard check, not by invoking the function against production.
- [ ] Step 1b: SMTP provider configured (also listed in section A above).
- [ ] Step 2: curriculum seed -- `npx supabase db push --include-seed --remote` against the
      production project, once, on a database with no real user data yet. (Migrations themselves
      now apply automatically on push to `main`; seeding never does, by design -- see
      DEPLOYMENT.md.)
- [ ] Step 3: confirmed via the dashboard check above; no manual `functions deploy` needed on
      production unless deploying outside the normal push-to-`main` flow.
- [ ] Step 4: first invitation + first admin bootstrapped (section A above).
- [ ] Step 5: static host chosen and configured --
      [`netlify.toml`](../netlify.toml) is ready to use for the Netlify option; `NEXT_PUBLIC_SUPABASE_URL`
      / `NEXT_PUBLIC_SUPABASE_ANON_KEY` set as that host's build-time env vars from
      [`.env.production.example`](../.env.production.example)'s values for *this* project, never
      the staging ones.
- [ ] Step 5: Auth Site URL / Redirect URLs updated to the real deployed domain (section A above).
- [ ] Section C below (backup) has a first run scheduled before real user data accumulates.

## C. Backup procedure

(Full detail: DEPLOYMENT.md's Backups section)

- [ ] Confirmed understanding: the free tier has **zero automatic backups** -- this procedure is
      the only backup that will exist, not a supplement to one Supabase provides.
- [ ] `supabase/migrations/*.sql` + `supabase/seed.sql` are already the schema/curriculum backup
      (append-only, already in version control) -- nothing to do here beyond keeping that true.
- [ ] A recurring (manual or cron) job runs, at a cadence appropriate to actual usage (daily is
      reasonable for 2-100 learners):
      ```bash
      npx supabase db dump --remote --data-only -f backup-$(date +%F).sql
      ```
- [ ] Each dump is copied somewhere durable outside Supabase (the user's own machine or a private
      cloud-storage folder they already control) -- not left only on the machine that produced it.
- [ ] This is set up **before** the first real learner signs up, not retrofitted after.

## D. Rollback procedure

(Full detail: DEPLOYMENT.md's Rollback procedures section)

- [ ] **Frontend:** confirmed the chosen static host's deploy history / one-click rollback feature
      before go-live, so reverting a bad frontend deploy is a known, rehearsed action, not
      something figured out for the first time during an incident.
- [ ] **Database:** no rollback action exists or is ever attempted for migrations -- a regression
      is fixed by writing, testing locally, and pushing a new corrective migration (as
      `00011`-`00014` already did), never by editing or reverting an applied one (AGENTS.md rule 4).
- [ ] **Edge Function:** confirmed `delete-account`'s previous source is recoverable from version
      control (it always is, since it's committed) so `supabase functions deploy delete-account`
      can redeploy an earlier version if a bad one ships.

## E. Non-destructive production smoke test

(Full detail: DEPLOYMENT.md Step 6, part 2 -- **never run `npm run test` or `npm run test:e2e`
against production; this is the by-hand replacement for that, specifically because it's safe to
run against the real project**)

- [ ] Deployed site loads; landing page and `/login` render without console errors.
- [ ] A `beta_invitations` row is seeded for one disposable test email the operator controls
      (section A above).
- [ ] Sign up with that email through the real signup form; confirmation email arrives (validates
      the SMTP setup end to end) and its link lands on the production domain, not `localhost`.
- [ ] Log in as that account; dashboard renders.
- [ ] Delete that account via Settings > Delete account (the same path a real learner would use --
      this also confirms the `delete-account` Edge Function actually works against this project).
- [ ] Confirm login with that email now fails (the account is actually gone, not just hidden).

Nothing in this smoke test touches another person's account, row, or data, and none of it uses a
service-role key or the automated test runners.
