# Deployment

**No hosted Supabase project, static host, or domain has been created or configured.** No DNS has
been touched and nothing has been deployed anywhere -- all of that requires explicit approval that
hasn't been given yet. This is a plan to follow when that approval is given, written so the first
real deployment isn't improvised.

**GitHub status (this part has actually happened):** the code is on GitHub at
`https://github.com/Fayaj-Nakib/DeutschTogether`, pushed to `main`, confirmed with the remote SHA
matching the local HEAD. Every step below -- from "create a Supabase project" onward -- is still
unexecuted; having a GitHub repository doesn't imply any of the hosted-Supabase or static-hosting
steps have happened, since this app's own static-export build doesn't depend on GitHub at all
(no GitHub Actions/Pages deploy is wired up; the static host in Step 5 builds from the repo
directly or from a manual upload, whichever that host's own setup flow asks for).

This pass (2026-12-19) verified the specifics below -- backup limits, auth email limits, Edge
Function default secrets, and the free-tier pause/restore window -- against Supabase's current
published docs (`supabase.com/docs/guides/platform/backups`, `.../going-into-prod`,
`.../functions/secrets`, `.../platform/free-project-pausing`), since defaults like these change
over a product's lifetime and shouldn't be assumed stable from memory.

**See [`DEPLOYMENT_CHECKLIST.md`](./DEPLOYMENT_CHECKLIST.md)** for the checkable, at-a-glance
version of everything below -- production auth/email/invitation requirements, the deployment
steps, backup procedure, rollback procedure, and a non-destructive production smoke test. This
document is the narrative explaining *why* each item there matters; that one is for running
through at actual deploy time.

## Local development (this is what has actually been run)

```bash
npm install
npx supabase start          # Docker required; starts local Postgres/Auth/Storage/Studio
cp .env.example .env.local  # fill in the URL + anon key that `supabase start` printed
npx supabase db reset       # applies every migration + seed.sql
npm run dev
```

Everything described elsewhere in these docs (test results, build output) was verified against
this local stack only.

## Step 1: create a Supabase project (free tier)

1. Create a project at supabase.com (free tier: covers this app's scale -- 2-100 users -- with
   room to spare; no card required for the free tier at time of writing, but verify current terms
   before proceeding).
2. From the project's API settings, copy the project URL and `anon` public key into a real
   `.env.local` (and into whatever environment-variable mechanism the chosen static host uses for
   the production build -- these two values are safe to expose publicly; they're protected by RLS,
   not secrecy, per docs/SECURITY.md).
3. **Never** put the `service_role` key in any `NEXT_PUBLIC_*` variable, in `.env.example`, or
   anywhere the frontend bundle can reach. It belongs only in the Edge Function's own secret
   store (step 3, though as corrected there it's actually already present automatically).

## Step 1b: configure a zero-cost production auth email provider (prerequisite, before real signups)

**This is a real prerequisite, not an optional polish step.** Supabase's own built-in email
sender is rate-limited to **2 emails per hour** per project (Supabase's own docs: "As of 3 Sep
2024, this has been updated to 2 emails per hour", and this limit can only be raised by switching
to a custom SMTP provider). Two emails an hour cannot serve 2-100 learners signing up and
resetting passwords even during a quiet private beta -- a handful of people trying to sign up
within the same hour would already exceed it, and everyone past the first two would see their
signup silently stall waiting on an email that hasn't actually failed, just queued behind Supabase's
own throttle. This must be fixed before announcing the beta, not discovered from a support
question afterward.

Fix: add a free-tier custom SMTP provider under **Authentication > Emails > SMTP Settings** in the
Supabase dashboard. Doing so raises Supabase's own default limit to **30 new users per hour**
(configurable higher from Authentication > Rate Limits once the SMTP provider can sustain it), and
makes Supabase's own docs' production checklist happy ("Use your own SMTP credentials so that you
have full control over the deliverability of your transactional auth emails"). For a 2-100-learner
beta, any provider with a zero-cost tier that comfortably covers a few hundred emails a month
works; **Brevo's free plan** (300 emails/day, no card required, direct SMTP relay credentials) is
the most generous no-expiry free option found, and is a reasonable default recommendation here --
**no Brevo (or other provider) account has been created for this project**; this is a
recommendation to act on when going live, not something already done. Whichever provider is
chosen, Supabase's own docs recommend disabling that provider's link-tracking/click-tracking
feature for the auth emails specifically, since URL-rewriting trackers can break Supabase's
one-time confirmation/recovery links.

This complements, not replaces, the app's own password-recovery flow already shipped in
`src/app/forgot-password/page.js` / `src/app/reset-password/page.js` -- that code works
independent of which SMTP provider actually sends the email.

## Step 2: apply the schema and the initial curriculum seed

```bash
npx supabase link --project-ref <your-project-ref>
npx supabase db push          # applies supabase/migrations/*.sql, in order, to the hosted project
```

**Correction: `supabase db push` alone does not apply `supabase/seed.sql`.** Seeding a remote
project is a separate, explicit step -- the Supabase CLI only auto-runs `seed.sql` as part of
`supabase db reset`, which is local-only (it recreates the database from scratch). Against a
hosted project, run the seed with the dedicated flag the very first time, on a database that has
no real user data yet:

```bash
npx supabase db push --include-seed --remote
```

The CLI prompts for confirmation before applying either migrations or the seed; answer yes
deliberately rather than scripting past that prompt unattended for this one-time bootstrap. The
curriculum/reference rows in `seed.sql` do use `on conflict ... do update`, so re-running this same
command later (e.g. after adding more weeks) is safe and idempotent for that content -- but it was
written and tested only against an otherwise-fresh database, so still review it once before the
very first run on a new hosted project, and never run it as a reflex against a project that
already has real learner data without reviewing what it would touch first.

## Step 3: deploy the Edge Function

```bash
npx supabase functions deploy delete-account
```

**Correction (verified against the current docs):** no manual secret-setting step is needed here.
Every hosted Edge Function already has `SUPABASE_URL`, `SUPABASE_DB_URL`, and the service-role key
available in its environment automatically -- under the legacy name `SUPABASE_SERVICE_ROLE_KEY`,
or, on projects using the newer publishable/secret API key scheme, as
`SUPABASE_SECRET_KEYS['default']`. `delete-account`'s own source should read whichever of those
two the project actually exposes (confirm with `npx supabase secrets list` right after deploying,
and check the function's logs for the first real invocation) rather than assuming the older name.
Do **not** additionally run `supabase secrets set SUPABASE_SERVICE_ROLE_KEY=...` by hand -- that
would just redundantly duplicate a value Supabase already injects, and typing the service-role key
into a shell command is itself a needless exposure (shell history, process list) to avoid when it
isn't required.

## Step 4: bootstrap the first invitation and the first admin

This app is a private beta (`supabase/migrations/00015_beta_invitations.sql`): signup is rejected
for any email with no row in `beta_invitations`, with no exception for the very first user. Before
anyone -- including the eventual admin -- can sign up on the hosted project, seed that first
invitation by hand, via the Supabase SQL editor in Studio (never from a frontend client, since
there is deliberately no self-service write path to this table either):

```sql
insert into public.beta_invitations (email) values ('<the first real user''s email>');
```

That person can then sign up normally through the deployed app. Once they have an `auth.users`
row, grant them admin -- there is intentionally no self-service path to admin either
(docs/SECURITY.md):

```sql
insert into public.user_roles (user_id, role)
values ('<that user's auth.users id>', 'admin')
on conflict (user_id) do update set role = 'admin';
```

From that point on, every further invitation can go through the app's own Admin > Invitations tab
instead of the SQL editor -- the bootstrap step above is only needed once, for the first account.

## Step 5: build and host the static frontend

```bash
npm run build       # produces ./out
```

`out/` is a plain static site -- any static host works. Options that fit "zero recurring cost":
Cloudflare Pages, Netlify (free tier), GitHub Pages, or Vercel's static hosting. None of these has
been set up for this project -- no account has been created on any of them. A ready-to-use
`netlify.toml` already exists in the repo root for the Netlify option (build command, publish
directory, and the `NODE_VERSION` pin already set; it contains no credentials -- those still go in
the Netlify UI's own environment-variable settings, per the comments in that file). Whichever host
is chosen:

- Set the build command to `npm run build` and the output directory to `out`.
- Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` as the host's build-time
  environment variables -- the production project's own values (step 1), per
  [`.env.production.example`](../.env.production.example). For a staging deploy of the same host
  (Step 6, part 1), use the *staging* project's values instead, per
  [`.env.staging.example`](../.env.staging.example) -- never mix the two, and never commit either
  file with real values filled in (both stay in the host's own environment-variable UI, or in a
  local `.env.staging.local`/`.env.production.local`, which `.gitignore` already excludes).
- In Supabase Auth settings, set the **Site URL** to the deployed site's URL and add it (plus
  `<site>/reset-password`, which `forgot-password/page.js` builds its redirect link to) to the
  allowed **Redirect URLs** -- otherwise both signup confirmation links and password-reset links
  will point back at `localhost`. If a custom SMTP provider's link-tracking rewrites these URLs
  (see Step 1b), the one-time token in them can break before the learner ever clicks it, which is
  exactly why Supabase's docs recommend disabling tracking for the auth-email template specifically.

## Step 6: re-verify before calling it live

**Do not run this repo's integration/RLS test suite or Playwright E2E suite against the project
that real learners will use.** Those suites create and delete real `auth.users` rows, insert and
roll back real rows across every table, and `tests/integration/helpers.js` / `tests/e2e/helpers.js`
both require a service-role key specifically so they can do exactly that -- fine, even necessary,
against a database nobody's real progress lives in yet; not something to point at the production
project once a single real learner has signed up, since a test failure mid-run or a flaky
assertion could leave partial rows behind in a database you can't just `supabase db reset` anymore.

Two separate things belong here, and they are not interchangeable:

**1. Disposable staging verification (destructive tests allowed, but only against a throwaway project).**
Create a *second*, separate Supabase free-tier project used for nothing but this verification pass
-- never the one real learners will sign into. Point `.env.test.local` at it and run the full
suite exactly as locally:

**Safeguard (code-level, not just this document):** `tests/e2e/helpers.js`'s `adminTestClient()`
and `tests/integration/helpers.js`'s `adminClient()` -- the only two places this repo's test
suites build a service-role (RLS-bypassing) Supabase client -- both call
`tests/support/guard-against-production.js`'s `assertNotProduction()` first. Against a local URL
(`127.0.0.1`/`localhost`) it's a no-op, same as always. Against *any* other URL -- staging or
production alike, since both are `https://<ref>.supabase.co` and look identical -- it throws
unless `ALLOW_REMOTE_TEST_DB=1` is set explicitly for that shell session, which is why the command
below sets it inline rather than in `.env.test.local` itself (so it can never be accidentally left
set in a committed-adjacent file and forgotten). This exists specifically so a stale or
mis-copied `.env.test.local` can never silently run destructive setup/teardown against a remote
project by accident -- see that file's comments for the second, optional layer
(`SUPABASE_PRODUCTION_URL`).

```bash
# .env.test.local pointed at the STAGING project's own URL + its own anon/service-role keys --
# never the production project's
npx supabase link --project-ref <staging-project-ref>
npx supabase db push --include-seed --remote   # migrations AND curriculum seed (Step 2's flag) --
                                                # plain `db push` alone would leave weeks/vocabulary
                                                # empty and `curriculum_resources`/assessment specs
                                                # untested, silently passing tests that don't
                                                # actually exercise the real curriculum data path
npx supabase functions deploy delete-account   # same command as Step 3 -- the Edge Function has
                                                # its own deploy lifecycle, separate from db push,
                                                # and the account-deletion E2E test below exercises
                                                # it for real, not a mock
ALLOW_REMOTE_TEST_DB=1 npm run test                                      # unit + RLS/authorization
ALLOW_REMOTE_TEST_DB=1 E2E_BASE_URL=<staging-site-url> npm run test:e2e  # full browser flows,
                                                                          # against the deployed
                                                                          # staging site
```

Both the seed and the function must be present before running the suites here: `npm run test:e2e`
includes `tests/e2e/settings-account.spec.js`'s account-deletion flow, which calls the real
`delete-account` function, and several admin/curriculum-facing tests assume the seeded weeks and
vocabulary exist. Skipping either step doesn't make the suite fail loudly -- it makes parts of it
pass for the wrong reason (nothing to find) or fail with a confusing, unrelated-looking error.

This matters because RLS, invitation tokens, and the delete-account Edge Function have only ever
been exercised against the local CLI stack so far -- a *hosted* project is a different Postgres/
Auth instance (different network path, different auth email behavior, its own rate limits) and
deserves its own pass before being trusted, not an assumption that "it worked locally" transfers
automatically. Once this is green, the staging project can be torn down or left running for the
next release's verification -- it never holds real learner data, so there's nothing to preserve.

**2. Non-destructive production smoke test (after deploying to the real project, not instead of step 1).**
On the actual production project, do only read-only or fully-reversible-by-hand checks, by hand,
not by running the automated suites:

- Load the deployed site; confirm the landing page and `/login` render.
- Sign up with one disposable test email you control and immediately delete afterward (via the
  app's own Settings > Delete account, the same path a real learner would use -- this doubles as
  confirming the delete-account Edge Function actually works against this project), after first
  seeding an invitation for that email per Step 4.
- Confirm the confirmation/recovery email actually arrives (validates the Step 1b SMTP setup end
  to end) and that its link lands on the deployed domain, not `localhost`.
- Log in as that same disposable account, view the dashboard, then delete it.

Nothing in this smoke test touches another person's account, row, or data, and nothing in it is
run by the automated test runners (which assume throwaway state and a service-role key with no
rate limit of its own).

## Domain: fayajnakib.com, subdomain deutsch.fayajnakib.com

`fayajnakib.com` is an existing domain the user already owns; it is **not** this project's domain
and no DNS record on it has been created or modified by this app's work. The proposed layout is a
single subdomain carved out for this app -- `deutsch.fayajnakib.com` -- pointed at whichever
static host is chosen in Step 5 via a CNAME (or that host's documented equivalent -- some hosts
want an `ALIAS`/`ANAME` record instead of `CNAME` at the subdomain level; follow the chosen host's
own current instructions rather than assuming CNAME universally). A second, separate subdomain for
the API is never needed -- Supabase serves its own `<project-ref>.supabase.co` URL directly, and
the app talks to that URL from the browser; it has no reason to live under `fayajnakib.com` too.

HTTPS is not a separate step to plan for: every static host option listed in Step 5 (Cloudflare
Pages, Netlify, GitHub Pages, Vercel) provisions and renews a free TLS certificate automatically
for any domain or subdomain pointed at it, and Supabase's own hosted project URL is HTTPS-only by
default. **No DNS record on `fayajnakib.com` should be created or changed until the user
explicitly approves it**, per the standing constraint -- this section documents the plan, it does
not execute any part of it.

## Backups

**Correction:** the free tier gets **no automatic backups at all**, not a short rolling window --
Supabase's own docs say daily backups apply to "Pro, Team, and Enterprise Plan projects" and that
"Database backups are not available for download for Free Plan projects." Point-in-time recovery
is a separate paid add-on on top of that, for Pro and above. For a project on the free tier, there
is no built-in safety net to fall back on; the backup strategy below is not optional polish, it's
the only backup that will exist.

For a project this size, the practical zero-cost backup is:

- `supabase/migrations/*.sql` and `supabase/seed.sql` are already the full source of truth for
  schema and curriculum content, and already live in the project (append-only, per AGENTS.md rule
  4) -- re-applying them from scratch reconstructs an empty-of-users database exactly.
- For actual user-generated data (accounts, progress, custom vocabulary, group history), run
  Supabase's own recommended free-tier backup command periodically:
  ```bash
  npx supabase db dump --remote --data-only -f backup-$(date +%F).sql
  ```
  (schema is already covered by the migrations above; `--data-only` avoids re-dumping it). Store
  the resulting file somewhere durable outside Supabase -- the user's own machine or a private
  cloud-storage folder they already control -- not on the Supabase project itself. This is a
  manual or cron-scheduled step, not something this app automates, and should be set up **before**
  real user data accumulates, not after. Note each dump is a logical export at that moment, not
  continuous protection -- data written between dumps is still exposed if something goes wrong, and
  each dump also counts toward the free tier's egress allowance, so daily is reasonable for 2-100
  learners but dumping on every write is not.

## Infrastructure limitations (free tier)

- Supabase free tier: a project pauses after roughly 7 days of low database activity and must be
  manually un-paused from the dashboard -- acceptable for a private beta with 2-100 learners who
  are expected to use it somewhat regularly, but worth knowing before silence is mistaken for an
  outage. Supabase emails a warning roughly a week before pausing and a confirmation once paused.
  A paused free project stays restorable for up to 90 days afterward, not indefinitely, so a pause
  that goes unnoticed for months would still eventually need the backup from the Backups section
  above, not just an un-pause click. Also has a hard row-count/storage ceiling and a monthly
  API-request ceiling; both are far above what 2-100 learners doing a daily lesson would generate,
  but should be watched (see Usage monitoring) rather than assumed.
- Edge Functions on the free tier have a monthly invocation ceiling and a per-invocation CPU time
  limit; `delete-account` is the only Edge Function this app uses and is invoked rarely (only on
  account deletion), so this is not expected to be a constraint.
- Static hosts on their free tiers (Cloudflare Pages, Netlify, GitHub Pages, Vercel) all have
  bandwidth/build-minute ceilings that are generous relative to a 2-100-user static site; none of
  this app's assets are large (no video, no uncompressed images beyond app icons).

## Usage monitoring

No paid monitoring service is in scope (per the zero-cost constraint). Free, built-in options to
rely on instead:

- Supabase's own dashboard (Database > Reports, Auth > Users) shows active connections, request
  volume, and signed-up user counts at a glance -- sufficient to notice approaching a free-tier
  ceiling well before hitting it.
- The in-app admin "Overview" tab (`src/app/(app)/admin/page.js`, backed by
  `get_admin_usage_metrics()`) already surfaces real learner counts and activity from the app's own
  perspective, independent of the Supabase dashboard -- this is the first place to check for
  "is this actually being used" during a private beta.
- The chosen static host's own free analytics (e.g. Cloudflare Pages' built-in request analytics)
  cover frontend traffic without adding a dependency.

## Rollback procedures

- **Frontend**: every static host listed in Step 5 keeps prior deployments and supports reverting
  to a previous build with one click/command (e.g. Cloudflare Pages' "rollback to this deployment",
  Netlify's deploy history, Vercel's instant rollback). Because this is a static export with no
  server runtime, a rollback is purely "serve the previous `out/` build" -- there is no server
  process or migration state tied to a specific frontend version.
- **Database**: migrations are append-only (AGENTS.md rule 4) specifically so there is never a
  destructive migration to "roll back" -- a bad migration is fixed by adding a new, corrective
  migration (as `00011`/`00012`/`00013`/`00014` already did for real bugs found by the test suite),
  never by editing or reverting an applied one. If a migration introduces a genuine regression in
  production, the fix is: write and test the corrective migration locally first (full suite green),
  then `supabase db push` it, rather than attempting to undo history.
- **Edge Function**: `supabase functions deploy delete-account` can be re-run with a previous
  version of the function's source (kept in version control) to revert it; Supabase does not keep
  its own function-version history on the free tier, so the function's source in the project's own
  repository is the actual rollback mechanism.

## What explicitly has not happened

The GitHub repository exists and is pushed (see the status note at the top of this document) --
that is the one piece of this plan that is actually done. Nothing else is: no Supabase project has
been created, no custom SMTP provider has been configured, no static host has been set up, no DNS
record on `fayajnakib.com` has been created or modified, and no domain, hosting account, or paid
service of any kind has been purchased or configured. All of the above requires the user's
explicit go-ahead per the original brief's constraints, and none of those steps should be taken
without it.
