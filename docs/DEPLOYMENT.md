# Deployment

**Status as of 2026-12-19:** code is on GitHub at `https://github.com/Fayaj-Nakib/DeutschTogether`
(pushed to `main`, remote SHA confirmed matching local HEAD at the time of each pass below). Per
the user, a hosted Supabase project now exists (free tier, Sydney region) and is connected to
that GitHub repository with automatic deployment enabled. This assistant has not queried or
modified that hosted project directly, in either pass -- everything below that isn't explicitly
marked as the user's own report is still only verified against a local Supabase instance. No
static host, domain, or DNS record exists yet; those still require explicit approval not yet
given.

## Automated deployment architecture (GitHub integration)

The deployment strategy is: **push an approved change to `main`, and Supabase's own GitHub
integration deploys the database side automatically** (migrations, and any Edge Function declared
in `supabase/config.toml`); the static frontend deploys automatically too, via Netlify's own
GitHub integration once that's set up (Step 5). Verified against Supabase's GitHub-integration
docs (`supabase.com/docs/guides/deployment/branching/github-integration`), with the "Deploy to
production" option enabled under Project Settings > Integrations on the hosted project, a push or
merge to the production branch automatically:

- **Applies new migrations** from `supabase/migrations/*.sql`, in order -- the same effect as
  `supabase db push --remote`, just triggered by the push instead of run by hand.
- **Deploys Edge Functions declared in `supabase/config.toml`** under `functions.<slug>` --
  `delete-account` now has a `[functions.delete-account]` section specifically so this covers it
  (it didn't before this pass; an undeclared function is silently skipped by this automatic path,
  even though it deploys fine via the manual `supabase functions deploy delete-account` in Step 3,
  which names the function directly and was never affected).
- **Does NOT run `supabase/seed.sql`**, ever, automatically -- seeding stays a deliberate, manual
  step (Step 2), consistent with it being reference/curriculum data, not schema.
- **Does NOT touch Auth/API configuration** -- Site URL, Redirect URLs, the SMTP provider setting,
  etc. (Step 1b, Step 5) are still set once by hand in the dashboard; push-to-deploy only covers
  schema and functions.

**What this means in practice, that didn't matter when every step here was manual:** every
migration merged to `main` now runs against the real hosted project automatically, with no review
gate of its own beyond GitHub's -- so `00016_explicit_api_grants.sql` (added this pass) is not
optional polish, it's the difference between this architecture working at all and every post-merge
query failing with "permission denied for table ...", since Supabase's current default no longer
auto-grants a new table's access the way this project's whole schema (`00001`-`00015`) assumed
when it was written. See docs/SECURITY.md's "Deployment-compatibility audit" section for the full
finding and how it was verified without touching the hosted project.

**Still correct and unaffected by any of the above:** the manual `supabase link` + `db push` /
`functions deploy` commands documented in Steps 2 and 3 below. They're the same commands used for
the disposable *staging* project (Step 6), which is deliberately not wired to GitHub's automatic
deploy (a throwaway project a human controls directly, not something a merge to `main` should
touch), and they remain the right tool for a one-off manual push against production too, if ever
needed outside the normal push-to-deploy flow.

This pass (2026-12-19) verified the specifics below -- backup limits, auth email limits, Edge
Function default secrets, the free-tier pause/restore window, and the GitHub-integration behavior
above -- against Supabase's current published docs (`supabase.com/docs/guides/platform/backups`,
`.../going-into-prod`, `.../functions/secrets`, `.../platform/free-project-pausing`,
`.../deployment/branching/github-integration`), since defaults like these change over a product's
lifetime and shouldn't be assumed stable from memory.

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

**Per the user, this step is done** for the production project (free tier, Sydney region),
connected to GitHub with automatic deployment enabled (see above). The steps below are kept as
written -- both because they're the reference for setting up the *second*, disposable staging
project (Step 6), which is a genuinely separate project a human sets up the same way, and because
this assistant has not independently verified the production project's settings against them.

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

### Branded email templates and the intended sender identity

Five branded, green-themed HTML templates live in `supabase/templates/` (`confirmation.html`,
`invite.html`, `recovery.html`, `email_change.html`, `reauthentication.html`), wired to Supabase's
real built-in email slots via `supabase/config.toml`'s `[auth.email.template.*]` sections. Locally
(`npx supabase start`), these already render and are captured by Mailpit
(`http://127.0.0.1:54324`) with no provider configured at all -- verified directly against the
local stack for all five (each one triggered for real: a signup, an admin invite, a password
reset, an email-address change, and GoTrue's raw `/reauthenticate` endpoint), not just read as
HTML source.

**`enable_confirmations = false` is this project's deliberate local-dev default** (so a fresh
signup is immediately usable without clicking an email) -- the confirmation template still needs a
restart (`npx supabase stop && npx supabase start`, not `db reset`, which only resets data, not
the running auth service's config) to verify by hand, since `config.toml` changes don't take
effect on a running stack until it restarts.

Supabase has no literal "security notification" email slot. `reauthentication` (a short
verification code, not a link) is the closest real, wireable one for a sensitive account action,
so that's where "account security notifications" is mapped. **The app does not currently call
`supabase.auth.reauthenticate()` anywhere** -- this template is prepared and will render correctly
the instant something in the app does, but nothing today triggers it as a live "new sign-in"
alert; building that would be a separate, unrequested feature.

**Intended sender identity for the hosted project** (prepare, do not assume configured):

- Sender name: `DeutschTogether`
- Sender address: `noreply@deutsch.fayajnakib.com`

Setting this on the hosted project, once a custom SMTP provider (above) is configured, is done
under **Authentication > Emails > SMTP Settings** (sender name/address fields) in the Supabase
dashboard -- entirely a dashboard setting, not something any file in this repo can set. The
sender address's domain (`deutsch.fayajnakib.com`, see "Domain" section below) needs its own SPF/
DKIM/DMARC DNS records for the chosen SMTP provider before real delivery will pass spam filters
reliably; the provider's own setup flow generates the exact records to add. **No such DNS record
has been created** -- this is a configuration step to do deliberately when actually enabling
production email, not something to infer is already done.

Supabase's dashboard email-template editor (where these same five templates would eventually be
pasted for the hosted project) is reportedly gated behind having a custom SMTP provider configured
first on a Free-plan project -- this has not been independently re-verified against the hosted
project this pass (no SMTP provider has been set up there), so treat it as the reason to do SMTP
setup first, not as something already confirmed blocking anyone right now.

## Step 2: apply the schema and the initial curriculum seed

**On the production project, the migration half of this now happens automatically** on every
merge to `main` (see "Automated deployment architecture" above) -- the commands below are what
that automatic step is equivalent to, and are still the right ones to run by hand against the
disposable staging project (Step 6), or for a one-off manual push against production if ever
needed outside the normal flow.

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
deliberately rather than scripting past that prompt unattended for this one-time bootstrap.

**Reproducibility (fixed this pass; verified locally):** only `languages` and `cefr_levels` had a
real `on conflict ... do update` -- the course, its 16 modules, and every lesson/exercise/
vocabulary/resource/assessment row had no natural unique key to put one on, so re-running
`seed.sql` against a database that already had them would have inserted a second, fully duplicate
copy of the entire curriculum every time, silently. `seed.sql` now checks once, right after the
language/CEFR rows, whether an A1 course already exists at all -- if so, it logs a notice and
returns immediately, before creating anything else. Verified by hand: reset the local database
once (seed applies normally), then piped `seed.sql` into the same database a second time directly
-- course/module/lesson/exercise/vocabulary counts were identical before and after, and the notice
printed. This makes the whole file safe to run more than once against the same project, which
matters because `db push --include-seed --remote` is always a deliberate, manual command (the
GitHub integration never runs `seed.sql` automatically -- see above), but a realistic one to run
again later by hand, on purpose, more than once against the same project (adding week 7, fixing a
typo in an exercise, re-seeding the disposable staging project after tearing it down and
recreating it, etc.), not just once at bootstrap.

**Correction (2026-12-20, source-code review): this guard is matched on `cefr_level_id` alone, not
on an exact course title string.** It used to check `title = 'A1 Foundations'`; that string had
already drifted once in this project's own history (`'A1 Foundations - 16-Week Plan'` ->
`'A1 Foundations'`, de-emphasizing calendar-week framing), entirely within the local dev database
-- the hosted project was seeded once, at bootstrap, before that rename, and was never re-seeded
since (see "Applying the curriculum transition to an existing (hosted) database" below). A
title-exact guard run against hosted would not have recognized the existing course under its old
title at all, and would have inserted a second, duplicate one. There is only ever one A1 course,
so matching on `cefr_level_id` existence alone is both simpler and actually correct.

**Separation from test fixtures:** `seed.sql` only ever inserts into pure reference/curriculum
tables (`languages`, `cefr_levels`, `courses`, `modules`, `lessons`, `exercises`, `vocabulary`,
`curriculum_resources`, `assessments`, `assessment_questions`) -- never `auth.users`, `profiles`,
or any learner-owned table. Every test fixture (throwaway users, groups, flashcards, attempts) is
created dynamically by `tests/e2e/helpers.js` / `tests/integration/helpers.js` at test run time,
never by this file -- so running `seed.sql` against any project, including production, can never
create a test account or test data, and deleting test data never touches real curriculum content.

Still review `seed.sql` once before the very first run on a new hosted project, and never run it
as a reflex against a project that already has real learner data without reviewing what it would
touch first -- the guard above stops *duplication*, it is not a substitute for reading a diff.

## Applying the curriculum transition to an existing (hosted) database

**The production deployment gap this closes (2026-12-20):** most of the competency-based redesign
-- the 27-item competency framework, `competency_prerequisites`, the 16 `grammar_patterns`, the
"Learn the Basics" / "Put It Into Practice" lesson split for weeks 2-16, the new week-17 unit, and
four new checkpoint/practice assessments -- was built entirely by editing `supabase/seed.sql`. Per
"Step 2" above, the automatic GitHub-integration deploy only ever runs `supabase db push --remote`
(migrations, schema only); it has never run `seed.sql`, automatically or otherwise, against the
hosted project. The hosted project was seeded exactly once, at initial bootstrap, with the
*pre-redesign* curriculum, and has had real learner accounts and progress on top of it ever since.
Every curriculum change made by editing `seed.sql` during this redesign -- in every session that
did so -- has therefore stayed local-only; none of it has ever reached the hosted database.

Re-running `seed.sql`'s `--include-seed --remote` step is not the fix: `seed.sql`'s own guard
(just above) is a single all-or-nothing check -- if an A1 course already exists, it returns
immediately, skipping *all* content below that point, old and new alike, so it would add nothing.
Even if the guard were removed, `seed.sql` has no way to add the new content without either
duplicating the course/modules/lessons that already exist, or blindly re-inserting vocabulary and
exercises that already exist.

**The fix:** `supabase/migrations/00041_curriculum_production_transition.sql` defines
`public.apply_curriculum_transition()`, a `SECURITY DEFINER` SQL function, additive and idempotent,
that upgrades an *existing* A1 course in place rather than re-seeding from scratch. It finds the
course by `cefr_level_id` (not by title -- see the correction above), corrects the title/
description, adds the 27 competencies/21 prerequisites/16 grammar patterns and re-tags every
evidence-bearing exercise with them, splits each of weeks 2-16's single original lesson into its
two redesigned halves *in place* (the original lesson row keeps its id; only a new second lesson
is inserted, and only the later exercises are repointed to it by `exercise_id`), and adds the
week-17 unit and the four new assessments if missing. It never deletes or truncates anything, and
never touches a learner-owned table (`enrollments`, `lesson_progress`, `exercise_attempts`,
`flashcards`, `flashcard_reviews`, `mistake_logs`, `competency_progress`, `assessment_attempts`,
group membership, ...) at all. See the migration file's own header comment for the full design
rationale, including why the function is self-contained rather than calling into `seed.sql` (it
must also work against a database `seed.sql` never runs against).

Applying the migration itself (`supabase db push --remote`, same as any other migration, already
covered by the automatic deploy) only *defines* the function -- it changes no data by itself, on
any database, hosted included. Actually transitioning hosted's data requires one further,
deliberate step that this repository never runs for you:

```sql
-- Run once, by hand, against the hosted project (SQL Editor, or psql via
-- `npx supabase db execute` / a direct connection string) -- after
-- `supabase db push --remote` has applied 00041 so the function exists,
-- and after taking a backup (see "Backups" below: `supabase db dump
-- --remote --data-only`). Review the migration file before running this
-- against a database with real learner data.
select public.apply_curriculum_transition();
```

**Acceptance checks**, run against the hosted project immediately after (all read-only):

```sql
-- 1. Exactly one A1 course, titled 'A1 Foundations' (not the old
--    "- 16-Week Plan" suffix), 17 modules.
select title, (select count(*) from modules where course_id = courses.id) as module_count
from courses join cefr_levels on cefr_levels.id = courses.cefr_level_id
where cefr_levels.code = 'A1';

-- 2. 34 lessons (17 modules x 2), 7 assessments, 27 competencies, 21
--    competency_prerequisites, 16 grammar_patterns.
select
  (select count(*) from lessons) as lessons,
  (select count(*) from assessments) as assessments,
  (select count(*) from competencies) as competencies,
  (select count(*) from competency_prerequisites) as prerequisites,
  (select count(*) from grammar_patterns) as grammar_patterns;

-- 3. No learner's lesson_progress or exercise_attempts row was orphaned
--    (every one must still resolve to an existing lesson/exercise --
--    this returns zero rows if nothing broke).
select * from lesson_progress where lesson_id not in (select id from lessons)
union all
select * from exercise_attempts where exercise_id not in (select id from exercises);
```

**Execution-permission note (found 2026-12-21, fixed by migration `00042`):** `00041`'s own
`revoke execute on function public.apply_curriculum_transition() from public;` does **not**
actually restrict who can call it. Supabase grants `EXECUTE` on every new `public`-schema function
to `anon`, `authenticated` and `service_role` individually at creation time, which is a separate
mechanism from the standard Postgres `PUBLIC` grant that `revoke ... from public` undoes -- so
without a further fix, any signed-in (or even anonymous) client could have called this
curriculum-mutating function directly via `.rpc('apply_curriculum_transition')`, bypassing the
"only a human running raw SQL, once, by hand" model this section describes. Confirmed directly via
`select has_function_privilege('anon', 'public.apply_curriculum_transition()', 'execute')` (and the
same for `authenticated`/`service_role`) returning `true` against a database with only `00041`
applied. `supabase/migrations/00042_curriculum_transition_execute_hardening.sql` adds the missing
`revoke execute ... from public, anon, authenticated, service_role`, matching the pattern already
used elsewhere in this codebase (`00035`, `00039`). **`00042` must be pushed (`supabase db push
--remote`) before, or together with, `00041`** -- pushing `00041` alone, even briefly, leaves this
gap open on the hosted project; re-verified after the fix that only `postgres` (superuser) can
still execute the function.

A confirmed-safe local rehearsal of exactly this (not merely claimed -- run this session): reset a
local database, then run a disposable script that reverts it to a faithful pre-redesign shape
(drops the competency/grammar-pattern framework and the week-17 unit entirely, re-merges each
week 2-16's two lessons back into the single original row, reverts the course title to
`'A1 Foundations - 16-Week Plan'`) and inserts a representative learner -- enrolled, with completed
`lesson_progress`, `exercise_attempts` on exercises that the split later moves to the new "Part 2"
lesson, and a `flashcards`/`flashcard_reviews` pair. Calling `apply_curriculum_transition()` against
that database once produced row counts identical to a fresh database seeded directly from the
current `seed.sql` (1 course/17 modules/34 lessons/187 exercises/7 assessments/27 competencies/21
prerequisites/16 grammar patterns/472 exercise-competency tags/53 exercise-grammar-pattern tags),
corrected the course title, and left every one of the fixture's learner-owned rows intact: the
`lesson_progress` row for the split week still pointed at the same lesson id (now "Part 1") with
its original score and `completed` status; the `exercise_attempts` for the two exercises the split
moved to "Part 2" now correctly showed that lesson's new id, keyed throughout by their unchanged
`exercise_id`; the flashcard's vocabulary row was untouched. Calling the function a second time
against the already-transitioned database produced byte-identical counts (confirming
re-application safety), and calling it against a database with no A1 course at all (a genuinely
fresh database, before `seed.sql` runs) logged a notice and returned without error. This rehearsal
was repeated independently on 2026-12-21 (fixture rebuilt from scratch, via a real signed-in user
and the real `complete_lesson` RPC rather than raw SQL for the learner-owned rows) specifically to
verify the `00042` permission fix didn't change any of the above -- same row counts, same
preservation, same idempotency, confirmed again. The full local test suite (`npx supabase db reset
&& npm run test`, 169/169 as of 2026-12-21) and `npm run build` were re-verified clean after adding
both migrations; neither was run against the hosted project itself anywhere in this process, per
this task's own constraint.

## Step 3: deploy the Edge Function

**On the production project, this now also happens automatically** on every merge to `main`,
specifically because `supabase/config.toml` now declares `[functions.delete-account]` (added this
pass -- without it, the GitHub integration's automatic deploy silently skips any function not
declared there, even though the manual command below was never affected by that). The command
below remains correct for the disposable staging project, and as a manual fallback.

```bash
npx supabase functions deploy delete-account
npx supabase functions deploy send-beta-invitation
```

**`send-beta-invitation`** (added 2026-12-20, see docs/SECURITY.md's "Comprehensive-overhaul
brief" section) is what makes the Admin > Invitations tab's "Send invitation" button actually send
an email, via Supabase Auth's own `inviteUserByEmail` -- it reuses the same SMTP provider configured
in Step 1b for every other auth email, so there is nothing additional to provision for it. It has
its own `[functions.send-beta-invitation]` entry in `supabase/config.toml`, so the automatic
GitHub-integration deploy covers it the same way it covers `delete-account`.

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
That tab now genuinely emails an invitation (via `send-beta-invitation`, see above) as long as
Step 1b's SMTP provider is configured; if it isn't, or delivery fails for any reason, the
invitation is still authorized and the tab's "Copy signup link" action lets the admin share the
signup link directly instead, the same manual workflow this step just performed by hand.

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
  `<site>/reset-password`, which `forgot-password/page.js` builds its redirect link to, and which
  `send-beta-invitation` also redirects invited learners to, to set their initial password) to the
  allowed **Redirect URLs** -- otherwise signup confirmation links, password-reset links, and
  invitation links will all point back at `localhost`. If a custom SMTP provider's link-tracking
  rewrites these URLs (see Step 1b), the one-time token in them can break before the learner ever
  clicks it, which is exactly why Supabase's docs recommend disabling tracking for the auth-email
  template specifically.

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

**Done (see the status note at the top of this document):** the GitHub repository exists and is
pushed; per the user, a production Supabase project exists (free tier, Sydney) connected to it
with automatic migration/function deployment on push to `main`.

**Still not done:** no custom SMTP provider has been configured (Step 1b is still a real
prerequisite before real signups), no static host has been set up (Netlify's `netlify.toml` is
ready, but no Netlify account/site exists), no DNS record on `fayajnakib.com` has been created or
modified, no disposable staging Supabase project exists yet (Step 6), and no domain, hosting
account, or paid service of any kind has been purchased or configured. This assistant has not
created any external account, deployed anything, or modified the production Supabase project
directly in any pass. All of the above still requires the user's explicit go-ahead, and none of
those steps should be taken without it.
