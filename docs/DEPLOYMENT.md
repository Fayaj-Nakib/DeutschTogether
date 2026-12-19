# Deployment

**Nothing in this document has been executed against a real/hosted project.** No Supabase project
has been created, no DNS has been touched, and nothing has been pushed to GitHub or deployed
anywhere -- all of that requires explicit approval that hasn't been given yet. This is a plan to
follow when that approval is given, written so the first real deployment isn't improvised.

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
   store (step 3).

## Step 2: apply the schema

```bash
npx supabase link --project-ref <your-project-ref>
npx supabase db push          # applies supabase/migrations/*.sql, in order, to the hosted project
```

Do **not** run `supabase/seed.sql` blindly against a project that already has real user data --
it's idempotent for the curriculum/reference rows (`on conflict ... do update`) but was written
and tested against a fresh database. Review it once before the first push to a new project.

## Step 3: deploy the Edge Function

```bash
npx supabase functions deploy delete-account
npx supabase secrets set SUPABASE_SERVICE_ROLE_KEY=<from project API settings, service_role>
```

`SUPABASE_URL` and `SUPABASE_ANON_KEY` are already available to Edge Functions automatically;
only the service-role secret needs to be set by hand. Confirm with `npx supabase secrets list`
that no other secret leaked in by accident.

## Step 4: bootstrap the first admin

There is intentionally no self-service path to admin (docs/SECURITY.md). After the first real
user signs up, grant them admin directly with the `service_role` key, e.g. via the Supabase SQL
editor in Studio (never from a frontend client):

```sql
insert into public.user_roles (user_id, role)
values ('<that user's auth.users id>', 'admin')
on conflict (user_id) do update set role = 'admin';
```

## Step 5: build and host the static frontend

```bash
npm run build       # produces ./out
```

`out/` is a plain static site -- any static host works. Options that fit "zero recurring cost":
Cloudflare Pages, Netlify (free tier), GitHub Pages, or Vercel's static hosting. None of these has
been set up for this project. Whichever is chosen:

- Set the build command to `npm run build` and the output directory to `out`.
- Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` as the host's build-time
  environment variables (same values as `.env.local`, for the production project from step 1).
- In Supabase Auth settings, add the deployed site's URL to the allowed redirect URLs, or signup
  confirmation emails (if enabled) will link back to `localhost`.

## Step 6: re-verify before calling it live

Re-run the full test suite (docs/TESTING.md) against the **hosted** project before announcing it
to real learners:

```bash
# .env.test.local pointed at the hosted project's URL + its own anon/service-role keys
npm run test        # unit + RLS/authorization
npm run test:e2e    # full browser flows, against the deployed URL (set E2E_PORT or baseURL accordingly)
```

This matters because RLS, invitation tokens, and the delete-account Edge Function have only ever
been exercised against the local stack so far -- a hosted project is a different Postgres/Auth
instance and deserves its own pass, not an assumption that "it worked locally" is sufficient.

## Proposed subdomain

No domain is owned or configured for this project. If/when one is available, the suggested
layout is a single subdomain for the whole app (e.g. `learn.<your-domain>` or
`deutschtogether.<your-domain>`) pointed at the static host's CNAME target, with a second,
separate subdomain never needed -- Supabase serves its own `*.supabase.co` URL directly; the app
never needs its own API subdomain. HTTPS is not a separate step to plan for: every option listed
in Step 5 (Cloudflare Pages, Netlify, GitHub Pages, Vercel) provisions and renews a free TLS
certificate automatically for any domain or subdomain pointed at it, and Supabase's own hosted
project URL is HTTPS-only by default. No DNS record should be created until the user explicitly
approves it, per the standing constraint.

## Backups

Supabase's free tier does **not** include automatic point-in-time-recovery backups (that is a paid
add-on); the free tier does keep daily backups for a short rolling window, but do not rely on that
alone. For a project this size, the practical zero-cost backup is:

- `supabase/migrations/*.sql` and `supabase/seed.sql` are already the full source of truth for
  schema and curriculum content, and already live in the project (append-only, per AGENTS.md rule
  4) -- re-applying them from scratch reconstructs an empty-of-users database exactly.
- For actual user-generated data (accounts, progress, custom vocabulary, group history), schedule
  a periodic `pg_dump` against the hosted project's connection string (Supabase exposes one in the
  project's database settings) and store the dump file somewhere durable outside Supabase (e.g. the
  user's own machine or a private cloud-storage folder they already control). This is a manual or
  cron-scheduled step, not something this app automates, and should be set up before real user data
  accumulates, not after.

## Infrastructure limitations (free tier)

- Supabase free tier: projects pause automatically after a period of inactivity (currently ~1 week
  with no API requests) and must be manually un-paused from the dashboard -- acceptable for a
  private beta with 2-100 learners who are expected to use it somewhat regularly, but worth
  knowing before silence is mistaken for an outage. Also has a hard row-count/storage ceiling and a
  monthly API-request ceiling; both are far above what 2-100 learners doing a daily lesson would
  generate, but should be watched (see Usage monitoring) rather than assumed.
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

No GitHub repository exists for this project yet (confirmed: not a git repo at the time of
writing). No code has been pushed anywhere. No DNS record has been created or modified. No
Supabase project, hosting account, or domain has been purchased or configured. All of the above
requires the user's explicit go-ahead per the original brief's constraints, and none of those
steps should be taken without it.
