# Learning Guide: how DeutschTogether actually works

This is a tour of this specific codebase, written for someone who wants to learn the underlying
engineering by studying a real, working app -- not a generic tutorial. Every claim below points at
an actual file and can be checked by opening it. Where there's a design trade-off, the trade-off
is named, not hidden.

Each module below follows the same shape: the engineering problem, the files involved, how it
actually works, the trade-offs made and why, security considerations, and an exercise you can do
yourself against this codebase without needing to touch production.

---

## 1. Static export architecture (Next.js without a server)

**The problem.** Most Next.js tutorials assume a server is always running (Route Handlers, Server
Actions, middleware). This app has a hard constraint: zero recurring cost, so there is no server
to keep running. `next.config.mjs` sets `output: "export"`, which means `npm run build` produces
a folder of plain HTML/JS/CSS (`out/`) that any static file host can serve -- there is no Node
process at request time, ever.

**Files.** `next.config.mjs`; every file under `src/app/`; `src/hooks/use-require-auth.js`.

**How it works.** Every page in this app is a client component (`"use client"` at the top) that
fetches its own data in a `useEffect` after the page has already loaded in the browser, rather
than a server fetching data before sending HTML. Look at `src/app/(app)/dashboard/page.js`: the
exported `DashboardPage` function returns a skeleton immediately, then `useEffect` calls
`loadDashboardData(...)` and `setData(...)` once it resolves. Protected routes can't be guarded by
middleware (there is no server to run it), so each one calls `useRequireAuth()`
(`src/hooks/use-require-auth.js`), which renders nothing useful until the client-side auth state
has loaded, then client-side-redirects with `router.replace("/login")` if there's no session.

**Design decisions and trade-offs.** The obvious cost: a signed-out visitor briefly sees a loading
skeleton instead of an instant redirect, and the page's HTML (if someone viewed source) contains no
real content until JS runs -- this app accepts that because none of its pages need to be indexed by
search engines or rendered for crawlers. The benefit: genuinely zero server cost, and one deployment
artifact (a folder of static files) that works identically on Cloudflare Pages, Netlify, GitHub
Pages, or Vercel's static hosting (see docs/DEPLOYMENT.md).

**Security consideration.** Because there's no server, `useRequireAuth` is explicitly documented
as a UX nicety, not a security boundary (see its own comment, and docs/SECURITY.md) -- a modified
or scripted client could skip calling it entirely and go straight to querying Supabase. The real
boundary is Row Level Security (module 4 below), which runs in Postgres regardless of what the
client does or doesn't check.

**Exercise.** Add a new protected route, `/streak` say, that just shows "You're doing great!" to a
signed-in user. Wire it into `(app)/layout.js`'s nav, add `useRequireAuth()`, and confirm (a) a
signed-out visitor who types the URL directly gets redirected to `/login`, and (b) `npm run build`
still produces it as a static `○` route in the build output.

---

## 2. React data-fetching without a framework data layer

**The problem.** There's no React Query, SWR, or Server Components data cache here -- just
`useEffect` + `useState`. At this app's scale (2-100 users, infrequent navigation) that's a
reasonable choice, but it means every page has to handle its own loading/error/empty states by
hand, and it's easy to get that wrong.

**Files.** `src/app/(app)/dashboard/page.js`, `src/app/(app)/progress/page.js`,
`src/lib/queries/dashboard.js`.

**How it works.** The repeated shape across pages: `const [data, setData] = useState(null)` (or
`undefined` as a distinct "hasn't loaded yet" sentinel from "loaded and empty"), a `useEffect` that
fires the query keyed on `user?.id`, and a render that branches on `loading` → `error` →
`!data`/empty → real content. `loadDashboardData` (`src/lib/queries/dashboard.js`) deliberately
fires its Supabase queries in two `Promise.all` batches (the second batch depends on nothing from
the first, so they don't need to be sequential) rather than one-at-a-time `await`s, to avoid
needless request-waterfall latency.

**Design decisions and trade-offs, and a real bug this audit found.** The comment at the top of
`loadDashboardData` claims "every number here comes from a real query... there is no
synthetic/fabricated progress anywhere in this app" -- true, but until this audit, the function
never checked `res.error` on any of its Supabase calls, only `res.data ?? []`/`?? null`. That meant
a real failure (a dropped connection, a backend error) would silently render as "0 lessons
completed" instead of surfacing the dashboard's own `error` state, which already existed in the
page component but could never actually trigger. `tests/integration` doesn't cover this directly
(it's a failure-mode gap, not an authorization gap), but it's now fixed: every query result in
`loadDashboardData` and `loadUpcomingSessions` is checked and re-thrown, and `progress/page.js`
got the same treatment, which previously had no error state at all. This is the single most useful
lesson in this module: `data ?? []` is a convenient default *and* a way to silently swallow a real
problem -- know which one you mean at each call site.

**Security consideration.** None directly -- this is a reliability/UX concern, not an authorization
one, since RLS (module 4) is what actually decides what data a query can return in the first place.

**Update from the pre-deployment hardening pass: the rest of the app got this fix too, via a shared
hook instead of repeating the pattern by hand.** The gap named in the exercise below (originally:
"go fix `vocabulary.js`/`curriculum.js`/`groups.js` by hand, the same way `dashboard.js` was fixed")
has been closed -- but worth reading *how*, since the how is the more durable lesson than the
specific files. Copying `dashboard.js`'s inline `try/catch` + three pieces of `useState` into every
page would have meant the same five lines of boilerplate in a dozen places, with a dozen chances to
get one of them subtly wrong again later. Instead: `src/hooks/use-async-data.js` is a single
`useAsyncData(loader, deps)` hook that returns `{ data, error, reload, setData }` -- `data` stays
`undefined` while loading (preserving the exact `=== undefined` skeleton-check idiom every page
already used, so no page's render logic had to change shape), `error` is set only when `loader`
actually *throws* (an empty-but-successful array is not an error -- this distinction is the one
`data ?? []` collapses, and the one `tests/unit/use-async-data.test.js` exists specifically to
pin down), `reload()` lets a retry button re-run the loader, and `setData` allows an optimistic
local update (used by the flashcard-practice queue, which needs to remove a card from the list
immediately after rating it without waiting on a full network refetch). `src/components/ui/
error-state.jsx` is the one `ErrorState` component every page renders the same way. The lesson: when
you find yourself about to fix the same bug in its third file, that's usually the signal to extract
the shared piece instead of fixing the fourth, fifth, and sixth files the same way by hand.

**Exercise (updated).** The historical exercise above is done; `vocabulary.js`, `curriculum.js`,
`groups.js`, `admin.js`, and `assessments.js` all now throw on error and are wired through
`useAsyncData`/`ErrorState`. The exercise now is forward-looking: the next time you add a *new*
Supabase query helper anywhere in this app, use `useAsyncData` from the start rather than reaching
for a bare `useState`/`useEffect` pair -- open `src/app/(app)/vocabulary/page.js` as the reference
example of the pattern, and `tests/unit/use-async-data.test.js` to see how to test a component built
on it (it uses `@testing-library/react`'s `renderHook`, not a full page render).

---

## 3. PostgreSQL schema design for a multi-tenant learning app

**The problem.** Model a curriculum hierarchy, per-user progress, private groups, and assessments
in a relational schema where unrelated users' data must never leak to each other, without
denormalizing everything into one giant JSON blob (which would make RLS, the security layer,
impossible to apply cleanly).

**Files.** `supabase/migrations/00001` through `00014` (applied in order, append-only -- see module
8); docs/DATABASE.md for the full entity-relationship map.

**How it works.** The curriculum is a strict hierarchy: `languages → cefr_levels → courses →
modules (one per week) → lessons → exercises`, plus `vocabulary` and `curriculum_resources` hanging
off a `lesson_id`. Per-user state (`enrollments`, `lesson_progress`, `exercise_attempts`,
`daily_assignments`, `flashcards`, `mistake_logs`) is a separate set of tables, each with a
`user_id` foreign key, rather than columns bolted onto the curriculum tables -- this is what lets
one immutable curriculum serve many users' independent progress without any row-level duplication
of lesson content. Groups (`study_groups`, `group_members`, `group_invitations`,
`practice_sessions`, `session_participants`, `session_feedback`) are a third cluster, linked to
users via membership rows rather than any direct foreign key from a user to a group, so membership
itself can be revoked/left without touching the group or its history.

**Design decisions and trade-offs.** `user_roles` is a dedicated table, not a `role` column on
`profiles` -- see module 5 for exactly why (it's a security decision, not a modeling preference).
`study_plans` (migration `00004`) exists in the schema with full RLS but is never actually read or
written by any application code; `learner_preferences` + the lazily-generated `daily_assignments`
row ended up covering "the learner's plan" instead. This audit found that and left it alone rather
than either wiring it up (not asked for) or dropping it (an unforced, risky schema change) --
sometimes the right engineering call is to document a dead piece of schema clearly rather than
touch it.

**Security consideration.** Every table has RLS enabled from the migration that creates it (never
added later) -- see module 4. The schema itself encodes a privacy decision: `session_feedback` has
its own table (rather than a column on `session_participants`) specifically because each member's
post-session feedback must stay private even from other members of the same session who can see
everything else about that session; see docs/SECURITY.md's "What group-mates can and cannot see".

**Exercise.** Using Supabase Studio against your local `npx supabase start` instance, write the
`select` you'd need to answer "which lessons has a specific user completed, and what week are they
in" by joining `lesson_progress → lessons → modules`. Then compare it against what
`findNextLesson` in `src/lib/planner.js` actually does (it's solving almost the same question, but
for "what's left", not "what's done") and see how close your query comes.

---

## 4. Row Level Security as the real authorization boundary

**The problem.** With no server to hold authorization logic, and a published static frontend that
anyone can read the source of, where does "user A cannot read user B's private vocabulary" actually
get enforced?

**Files.** Every `alter table ... enable row level security` and `create policy ...` statement
across `supabase/migrations/`; `supabase/migrations/00006_groups.sql` for the trickiest case;
`tests/integration/rls.test.js`.

**How it works.** The frontend only ever holds the `anon` Supabase key, which carries no special
privilege of its own -- every query it sends is evaluated by Postgres itself against the caller's
JWT (`auth.uid()`), via whatever RLS policies exist on the table being queried. There are three
policy patterns in this schema:

- **Owner-scoped**: `using (user_id = auth.uid())`. Simple, and covers most per-user tables.
- **Published-content**: any authenticated user may `select` where `status = 'published'`
  (or `'planned'`, so next week's title is visible before its content exists); writes are
  admin-only.
- **Group-gated, via `SECURITY DEFINER` helper functions**: this is the subtle one. A naive policy
  on `group_members` that checks "is there a row in `group_members` for this group and this user"
  by querying `group_members` *from inside a policy on `group_members`* either recurses infinitely
  or gets rejected by Postgres outright. The fix, in `00006_groups.sql`, is `is_group_member(gid)`
  and `is_group_owner(gid)`: functions marked `security definer` (they run with the privileges of
  the function's owner, not the caller) so they can read `group_members` directly, bypassing RLS
  *inside the function body only*, and every policy that needs to check membership calls the
  function instead of querying the table directly.

**A concrete authorization gap this audit found and closed.** `user_blocks` (one user blocking
another) existed and could be written, but nothing ever *read* it -- a blocked user could still be
invited into a fresh group by the person who blocked them, because `accept_group_invitation()`
(the `SECURITY DEFINER` RPC that's the only way to accept an invite -- see below) never checked for
a block. Fixed in `supabase/migrations/00013_enforce_user_blocks.sql` by adding exactly that check
inside the function, and covered by a new case in `tests/integration/rls.test.js`. This is a good
example of why RLS alone isn't the whole authorization story -- a feature can have perfect RLS on
its own table and still be functionally unenforced if nothing in the write path ever consults it.

**Design decision: invitation tokens have no SELECT policy at all.** `group_invitations` is
reachable only through two more `SECURITY DEFINER` RPCs, `get_invitation_preview(token)` and
`accept_group_invitation(token)` (`00009_invitation_rpc.sql`). If a normal `select` policy existed
that let a token-holder read their own invitation row, it would also let anyone who merely guessed
or brute-forced a token value run `select * from group_invitations where token = '...'` and
enumerate every group's metadata. Routing through an RPC means the token is checked as a parameter
to a function with a controlled return shape (just the group name and inviter name), never as a
filter in an open-ended query.

**Security consideration.** This whole module *is* the security consideration. The practical habit
to take away: whenever you add a table, ask "what's the policy, and can I write a test where one
disposable account tries to read/write another disposable account's row through this exact path
and gets rejected" before you consider the feature done -- see AGENTS.md rule 2 and rule 5.

**Exercise.** Using two disposable local accounts (never real ones), create a group as account A,
generate an invite, and -- without accepting it -- try, as account B, to directly
`select * from group_invitations` for that row via the Supabase client. Confirm it returns nothing
(no SELECT policy reaches it), then confirm `get_invitation_preview(token)` returns only the group
name and inviter name when called with the real token. This is exactly what
`tests/integration/rls.test.js` already automates -- read that test afterward and compare.

**Addendum from the final pre-launch hardening pass: a function can look like it persists a write
and not actually do so, and the only way to know for sure is to run it.** Writing a parity review
of `decline_group_invitation()` against `accept_group_invitation()` (00017) surfaced code that had
shipped with `00009_invitation_rpc.sql` from day one and never been directly tested:

```sql
if inv.expires_at < now() then
  update public.group_invitations set status = 'expired' where id = inv.id;
  raise exception 'invitation has expired';
end if;
```

This reads as "mark it expired, then tell the caller it's expired" -- and the rejection half
genuinely works (the exception is real and does stop the accept/decline). The persistence half
never did: an uncaught exception inside a PL/pgSQL function aborts the *entire* enclosing
transaction, and for a single Supabase RPC call that enclosing transaction is the whole call --
every write made during it, including the `update` that ran one line before the `raise`, is rolled
back along with it. The row's `status` column was always left exactly as it was found, `'pending'`,
forever, for every invitation that ever expired, in every environment this code has ever run in.
Not a security bug (the live `expires_at < now()` check re-runs correctly every single call,
regardless of what the stored status says) but a real, years-possible data-accuracy bug: the group
owner's own invitations list (`src/app/(app)/groups/page.js`) counts `status === "pending"` rows,
so a stale invitation stayed counted as pending indefinitely.

**The general lesson, independent of this specific bug:** there is no way to make a database write
durably commit from inside a function call that goes on to raise an uncaught exception -- not with
a differently-placed `update`, not by catching and re-raising in a nested `BEGIN...EXCEPTION`
block (that nested block's own implicit savepoint rolls back everything inside it too, including
writes made before the catch). The only fixes are an autonomous transaction (`dblink`/
`pg_background` -- real infrastructure this project doesn't take on for one status flip) or moving
the persisting write to a different call that *doesn't* raise. The fix here
(`00019_invitation_expiry_persistence.sql`) does the latter: `get_invitation_preview()` never
raises and is always called first in the real UI flow, before either the accept or decline button
is even clickable, so doing the lazy-expire write there actually commits.

**A second, smaller lesson from fixing the first one: a function's own `RETURNS TABLE` output
columns are live identifiers inside its body, and can collide with a table column of the same
name.** The first attempt at the fix above raised `ERROR: column reference "status" is ambiguous`
on *every* call, including completely unaffected ones -- `get_invitation_preview`'s signature is
`returns table (group_id uuid, group_name text, invited_by_name text, status text, expires_at
timestamptz)`, and PL/pgSQL puts each of those names in scope as an identifier for the rest of the
function body. The new `update ... where status = 'pending'` line was genuinely ambiguous between
that output column and `group_invitations.status`. This was caught by actually running the
function against a real row in the local database (`docker exec ... psql ... select * from
get_invitation_preview(...)`) immediately after writing it, not by re-reading the SQL -- a second
read would likely have missed it too, since the line looks completely ordinary in isolation. The
fix is to alias the table and qualify every column in a statement like this (`update
group_invitations gi set status = ... where gi.status = ...`), and the habit worth keeping is: any
new statement inside a `RETURNS TABLE` function's body that references a column sharing a name
with one of its own output columns needs that same qualification, checked by running it, not by
proofreading it.

---

## 5. Authentication and the no-self-service-admin rule

**The problem.** Handle signup/login without writing any custom password or session code (a
classic source of security bugs), and make it structurally impossible for a user to grant
themselves elevated privileges, even if every other defense somehow failed.

**Files.** `supabase/migrations/00001_extensions_and_helpers.sql`; AGENTS.md rule 3;
docs/SECURITY.md's "Admin authorization" section.

**How it works.** Supabase Auth (GoTrue) issues the JWT on signup/login; `supabase-js` stores only
the session token, never a password, in the browser. There is no custom auth code in this app at
all -- which is itself the point: password hashing, session rotation, and token verification are
exactly the kind of code you don't want to hand-roll. On top of that, `user_roles` is a dedicated
table rather than a `role` column on `profiles`, specifically so that a user updating their own
profile (which they're allowed to do) has no column to flip to `'admin'`. The table has **no
insert/update policy reachable by ordinary clients at all** -- the only way in is
`promote_to_admin(target_user)`, a `security definer` function that itself calls `is_admin()` on
*the caller* before doing anything, so granting admin requires already being admin. The very first
admin in a new environment is granted directly with the `service_role` key (never via any
client-reachable path) -- see docs/DEPLOYMENT.md step 4.

**A gap this audit found: the check existed at the data layer but not at the route layer.**
`src/app/(app)/admin/page.js` never called `useRequireAuth({ adminOnly: true })` -- it relied only
on the generic "is anyone signed in" guard from `(app)/layout.js`. A non-admin who typed `/admin`
directly saw the whole admin shell UI. Every privileged write, and the metrics RPC itself
(`get_admin_usage_metrics()`, `00010_admin_metrics.sql`), still independently checked `is_admin()`
server-side and would have rejected them -- so this was a defense-in-depth gap, not an actual data
leak -- but it was still inconsistent with every other protected page in the app, and a real,
user-visible bug. Fixed by adding the missing `useRequireAuth({ adminOnly: true })` call; see
`tests/e2e/admin.spec.js`'s first test, which promotes nobody and confirms the redirect.

**Design decision.** `promote_to_admin` and `demote_admin` both re-check `is_admin()` on the caller
inside the function body, even though the function is only reachable if RLS already let the caller
through to call it at all -- this is deliberate belt-and-suspenders: the check lives in the one
place it can never be bypassed by a new policy change elsewhere accidentally loosening something.

**Exercise.** Write a Playwright test (or extend `tests/e2e/admin.spec.js`) that signs up a second,
non-admin account, has it attempt to call `supabase.rpc("promote_to_admin", { target_user: ownId })`
on itself directly from the browser console or test code, and asserts the call errors. This is the
same test already in `tests/integration/rls.test.js` at the database-client level -- the exercise
is reproducing it end-to-end through a real browser session instead.

**Addendum from the pre-deployment hardening pass: the same pattern, applied to signup itself.**
`supabase/migrations/00015_beta_invitations.sql` restricts this app to invited learners only --
needed once a real hosted project exists, since an unrestricted `/signup` would otherwise accept
anyone who finds the URL. It reuses every idea already established above, applied one layer
earlier, at signup rather than at promotion:

- A dedicated `beta_invitations` table, not a flag on an existing table -- RLS gives it admin-only
  select/insert/update/delete and **no self-service policy of any kind**, the same shape as
  `user_roles`.
- Enforcement lives in `handle_new_user()`, the trigger that already ran inside every `auth.users`
  insert (added back in `00002_identity.sql` to create the matching `profiles` row) -- it now checks
  the new user's email against `beta_invitations` *first*, and `raise exception`s if there's no
  match. A Postgres trigger exception rolls back the whole transaction, so an uninvited signup
  leaves **no** `auth.users` row at all, not a half-created account -- this is what makes it real
  enforcement rather than a UI inconvenience: it's underneath every possible client, not just the
  app's own signup form.
- `invite_to_beta`/`revoke_beta_invitation`/`list_beta_invitations` are `security definer` RPCs that
  each re-check `is_admin()` on the caller inside the function body -- the exact
  belt-and-suspenders pattern `promote_to_admin` already uses above, for the same reason.

**A subtlety worth knowing if you extend this:** a trigger exception doesn't reach the client as the
message you wrote. Empirically (not from documentation -- this was checked against the real local
stack), GoTrue surfaces it as a generic `AuthRetryableFetchError`, `"Database error saving new
user"`, HTTP 500 -- the signup page has to pattern-match that generic string to show a friendly
"this is a private beta" message (`src/app/signup/page.js`'s `BETA_REJECTION_PATTERN`), since the
real reason never arrives verbatim. If you add a second kind of signup-time trigger rejection later,
it will surface identically, and you'll need to either accept the same generic message for it too or
find another way to distinguish the cases (e.g. a distinct error code via a `raise exception ...
using errcode = '...'`, which GoTrue may or may not forward -- not verified here).

---

## 6. Scheduling: a client-generated daily planner with no server cron

**The problem.** Give each learner "today's lesson" without a server-side scheduled job (there's no
server) and without punishing a learner who misses a few days (no streak counters, per the PRD's
core principles).

**Files.** `src/lib/planner.js`; `tests/unit/planner.test.js`.

**How it works.** `ensureDailyAssignment` is called lazily, the first time a learner opens the
dashboard or Learn tab on a given calendar day *in their own timezone* --
`todayInTimezone(timezone)` uses `Intl`'s `en-CA` locale formatting specifically because it's a
reliable, built-in way to get a `YYYY-MM-DD` string for an arbitrary IANA timezone without a date
library dependency. It first checks for an existing `daily_assignments` row for
`(user_id, today's date)`; if none exists, it computes the next incomplete lesson
(`findNextLesson`: all published modules for the learner's active enrollment, ordered by week then
lesson sort order, minus whatever's in `lesson_progress` as completed, falling back to the last
lesson if everything's done) and inserts a new row.

**The same race condition pattern appears twice in this codebase -- learn it once, recognize it
everywhere.** Two near-simultaneous calls to `ensureDailyAssignment` (two open tabs, a fast
double-navigation) can both pass the "does a row exist" check before either has inserted, and both
then try to insert. Without a unique constraint, you'd get two assignment rows for the same day.
This schema has `unique (user_id, assignment_date)` backing the table, so the second insert fails
with Postgres error code `23505` (unique violation) -- which the function catches and responds to
by *re-fetching* the row the other call created, rather than erroring out to the user. The exact
same shape shows up in `src/lib/queries/assessments.js`'s `startOrResumeAttempt`, which this audit
added *after finding a real, live instance of the bug* in assessment attempts (see module 8) --
that one didn't have the unique constraint yet, so the race actually corrupted data before it was
fixed. Once you've seen this pattern -- check-then-insert, no constraint, no retry -- you'll
recognize it as a bug waiting to happen anywhere else it appears unguarded.

**Design decision: no streaks.** This is explicit in the module's own top comment. A missed day
doesn't reset anything; `findNextLesson` just returns whatever's next, independent of how many
calendar days have passed. This is a product decision with an engineering consequence: there's no
state anywhere that depends on *consecutive* days, which simplifies the whole module considerably
compared to a streak-tracking design.

**Exercise.** Using `tests/unit/planner.test.js` as a model, write a test that calls
`todayInTimezone` with a timezone on the opposite side of the International Date Line from UTC
(e.g. `"Pacific/Kiritimati"`) at a `Date` you construct to be right at a UTC-day boundary, and
confirm it returns the *local* calendar date, not the UTC one -- this is exactly the DST/timezone
correctness the module's own docstring claims, and it's worth proving to yourself rather than
taking on faith.

---

## 7. Spaced repetition: implementing a documented SM-2 variant

**The problem.** Schedule vocabulary flashcard reviews so that cards you know well are shown less
often and cards you struggle with are shown more often, without the complexity (and the
per-user-history data requirements) of a full modern algorithm like FSRS.

**Files.** `src/lib/srs.js`; `tests/unit/srs.test.js`; `src/app/(app)/practice/page.js`.

**How it works.** `computeNextReview(card, rating)` is a pure function -- no Supabase import, no
side effects -- that takes the card's current `{ repetitions, easeFactor, intervalDays }` and one
of four ratings (`again`/`hard`/`good`/`easy`, mapped to the "quality" values 2/3/4/5 that classic
SM-2 uses) and returns the next state. The core SM-2 behavior: the first successful review always
waits 1 day, the second always waits 6 days, and only the third onward multiplies the previous
interval by the ease factor -- this fixed 1-then-6 progression is what SM-2 actually specifies, not
an approximation. `hard` shrinks the resulting interval by 0.6x and `easy` grows it by 1.3x, on top
of the ease-factor adjustment everyone gets. The ease factor itself has a floor of `1.3` so a card
you keep rating "hard" can't have its interval shrink toward zero forever. `again` is the odd one
out: it doesn't touch `intervalDays` via the ease-factor formula at all -- it resets `repetitions`
to 0 and schedules the card `0.25` days (about 6 hours) out, for a same-session re-try.

**Design decision and trade-off (stated directly in the file's own comment).** Full FSRS would
likely schedule reviews more efficiently, but it needs enough review history per user to fit its
per-user parameters well -- something a brand-new app with no existing review data doesn't have.
SM-2 needs no fitting at all and is "good enough" at this app's actual scale. The code is written
so this is swappable later: `computeNextReview` is the only function any call site uses, so
replacing its internals with FSRS wouldn't require touching `src/app/(app)/practice/page.js` at all.

**Security consideration.** None really -- this is pure scheduling logic with no data-exposure
surface; `flashcard_reviews` (the history) and `flashcards` (the live schedule) are both
owner-scoped RLS tables like everything else per-user (module 3/4).

**Exercise.** `tests/unit/srs.test.js` already checks Easy > Good > Hard interval ordering after
one review. Extend it (or write your own) to simulate five consecutive "good" ratings on the same
card from a fresh state, and confirm the ease factor actually grows each time by exactly the SM-2
formula's amount (`0.1 - (5-4) * (0.08 + (5-4) * 0.02)` per step) rather than approximating it --
this is the kind of test that catches a typo'd constant immediately.

---

## 8. Testing strategy: unit, RLS integration, and real-browser E2E

**The problem.** Verify both "does the logic work" and "is unauthorized access actually blocked",
at a scale (private beta) where a real security bug would be a serious trust failure, without any
paid testing infrastructure.

**Files.** `tests/unit/*.test.js` (Vitest, pure functions: `srs`, `planner`, `grading`, `schemas`);
`tests/integration/*.test.js` (Vitest against a real local Supabase instance:
`rls`/`data-export`/`assessment-attempt-race`); `tests/e2e/*.spec.js` (Playwright, real Chromium,
two viewport projects); `scripts/run-e2e.mjs`; docs/TESTING.md.

**How it works, three layers:**

1. **Unit tests** need no database -- `srs.js` and `planner.js`'s `todayInTimezone` are pure
   functions by design specifically so they can be tested this way (see modules 6/7's "design
   decision" notes -- testability was part of why they were written as pure functions in the first
   place, not an afterthought).
2. **Integration tests** run against a real local Postgres via `npx supabase start`, using the
   actual `anon` client logged in as disposable test accounts -- never mocked. `rls.test.js` is the
   one that matters most: it creates two independent learner accounts and promotes a third to admin,
   then asserts things like "account B cannot read account A's `mistake_logs` row" by actually
   trying the query and checking it returns nothing, not by inspecting policy SQL. This caught four
   real bugs across this project's history (a group-creation RLS ordering bug, a token-generation
   encoding incompatibility, the `user_blocks` enforcement gap, and the assessment-attempt race --
   see docs/SECURITY.md for all four) *before* they reached a learner.
3. **End-to-end tests** drive a real browser against the real (locally running) app, including
   genuine two-`BrowserContext` tests (`tests/e2e/group-invite.spec.js`,
   `tests/e2e/admin.spec.js`) that simulate two separate people in two separate browser sessions --
   this is the only layer that actually clicks buttons and reads rendered text, so it's what caught
   the admin-route-guard gap and the assessment-attempt race (see below) that the other two layers
   either couldn't see or hadn't been pointed at yet.

**A concurrency bug this audit's E2E layer found, that the other two layers had missed.** Writing
`tests/e2e/assessments.spec.js` for the first time surfaced a genuine data-corruption bug:
`startOrResumeAttempt` (module 6's "same pattern twice" story) had no unique constraint backing its
check-then-insert, so two near-simultaneous calls (plausible from React's Strict-Mode double-effect
in dev, or just a double click) could both insert an `in_progress` attempt row for the same
assessment/user -- confirmed directly via `psql` showing exactly that duplicate pattern live in the
database. Fixed with a partial unique index
(`supabase/migrations/00014_assessment_attempt_race.sql`, partial so a future "retake" feature
could still insert a new attempt once a prior one is graded) plus the same catch-23505-and-refetch
pattern already used in `planner.js`. The lesson: a logic bug that unit tests can't see (there's no
"two simultaneous calls" to unit-test without faking concurrency) and an RLS test wouldn't catch
either (both rows belonged to the same, correctly-authorized user) was only found by actually
exercising the real page in a real browser and then going and looking at the database afterward.

**A test-infrastructure bug, fixed at the right layer.** Two Playwright invocations run at once
against one shared dev server caused real, intermittent "browser has been closed" failures -- this
was *not* an app bug, so the fix (`scripts/run-e2e.mjs`, an exclusive lock file around the
`playwright test` invocation) lives entirely in test tooling, not application code. Recognizing
which layer a failure belongs to -- app code, test code, or test infrastructure -- before "fixing"
anything was the single most repeated judgment call made throughout this project's testing work.

**Exercise.** Deliberately reintroduce the assessment-attempt race (comment out the `23505` retry
branch in `startOrResumeAttempt` and temporarily drop the partial unique index locally) and confirm
`tests/integration/assessment-attempt-race.test.js` fails. Then restore both and confirm it passes
again. This is the fastest way to actually trust that a regression test tests anything.

**More test-infrastructure lessons, from the pre-deployment hardening pass.** Three more
investigated-not-assumed causes of E2E flakiness, each worth knowing before you write the next test:

- **A dev-mode-only UI element can physically break a test, with nothing wrong in the app.**
  Next 16's idle route indicator (a small floating badge, bottom-left by default) was found, via a
  trace screenshot (not a guess), overlapping a real button at the mobile E2E viewport and
  intercepting its click for a full actionability-retry window. It only exists in dev mode --
  the static-export production build never renders it -- so disabling it (`devIndicators: false` in
  `next.config.mjs`) costs nothing in production-relevant coverage.
- **A locally-running service can go stale relative to a reset database, with no error until you
  hit it.** The local Supabase edge-runtime container had been running since before a `supabase db
  reset`, and silently stopped completing `delete-account` calls from the browser (though a direct,
  outside-the-browser script showed the same function responding correctly in ~150ms once the
  container was restarted). `tests/e2e/settings-account.spec.js`'s own file comment already named
  this exact failure mode before this pass even hit it.
- **Check what a UI "confirmation" actually is before writing a test around it.** A fix for
  `group-invite.spec.js`'s RSVP test initially assumed `rsvp()` (in `groups/page.js`) shows a
  "Thanks for the feedback" success toast, because that exact string appears a few lines away in the
  same file -- it doesn't; that toast belongs to the unrelated session-feedback form in the same
  component, and `rsvp()` has no success toast of its own at all. The tell was that the fix didn't
  actually fix anything on the first retry. The real fix was to stop looking for a UI signal that
  doesn't exist and poll the actual thing being asserted (the database row) with `expect.poll()`
  instead -- which is also simply more correct, since it's what the test is actually claiming to
  verify.
- **A machine under heavy, unrelated load produces real test failures that look exactly like app
  bugs.** One full-suite run showed 13 failures and a 57-minute runtime (versus the usual ~9
  minutes); re-running the same failing specs in isolation, once the host's CPU load (checked
  directly, not assumed: `Get-CimInstance Win32_Processor`, 84-88%) had settled, showed them passing
  cleanly. The discipline that kept this from being a wasted afternoon: don't conclude "it's just
  load" on faith -- check the load number, retest in isolation, and only then write that conclusion
  down, exactly the same evidentiary bar as any other root-cause claim in this document.

---

## 9. Deployment: static export + Supabase, at zero recurring cost

**The problem.** Get a Next.js app that needs a real Postgres database to a hosted URL without
paying for a server, a database, or a domain.

**Files.** `next.config.mjs`; docs/DEPLOYMENT.md (the full, step-by-step plan -- nothing in it has
been executed against a hosted project, per the standing instruction not to deploy without
explicit approval).

**How it works.** Two independent free tiers, combined: Supabase's free tier provides the actual
Postgres instance, Auth, and Edge Function runtime (for the one `delete-account` function this app
needs -- it's the only operation that needs a privileged `service_role` key, which must never reach
the browser bundle, so it runs server-side in a Supabase Edge Function instead); any static host
(Cloudflare Pages, Netlify, GitHub Pages, Vercel's static hosting) serves the `out/` folder that
`npm run build` produces. The two are connected by exactly two public, non-secret values
(`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`) baked into the static build at
build time -- they're safe to expose because they're protected by RLS, not by secrecy.

**A gap this audit found before anything was deployed.** The `delete-account` Edge Function had
been written and documented as "done," but had never actually been verified running -- a direct
`curl` against the local Edge Runtime returned `404 Function not found`. The cause: Supabase's
local Edge Runtime does not hot-reload a function it hasn't served before; it needs `supabase stop`
then `supabase start` to pick up a new or changed function. This is worth internalizing as a general
lesson about "done" claims: a function existing in source control and a function actually having
been exercised against a running instance are two different claims, and only the second one
justifies the word "done" in a status table.

**Design decisions.** Migrations are append-only (AGENTS.md rule 4) specifically so there is never
a destructive "undo" to perform in production -- a bad migration is corrected by a new migration
(as `00011` through `00014` all did for real bugs the test suite caught), never by editing or
reverting history. This also makes rollback simple to reason about: the frontend rolls back by
serving a previous static build (every listed host keeps deployment history for exactly this); the
database never needs to "roll back" at all, only forward with a fix.

**Exercise.** Follow docs/DEPLOYMENT.md's Step 1 and Step 2 against a brand-new, disposable
Supabase free-tier project of your own (not this project's eventual real one) -- create the project,
link it, and `supabase db push` this repo's migrations against it. Confirm all 15 apply cleanly to
a database that's never seen any of this project's data before, the same way `npx supabase db
reset` proves it locally. This is the actual test of whether "append-only migrations" really does
mean "replayable from empty," rather than just a rule written down and hoped for.

**Two more corrections from the pre-deployment hardening pass, both found by checking Supabase's
current docs rather than relying on assumption.** First: the free tier gets *no* automatic backups
at all (an earlier draft of DEPLOYMENT.md claimed "a short rolling window," which was simply wrong);
the only backup that will exist is the one you actually run (`supabase db dump`, documented in
DEPLOYMENT.md's Backups section). Second: Supabase's built-in auth-email sender is rate-limited to
2 emails/hour as of a Sep 2024 platform change -- nowhere near enough for even a quiet 2-100-learner
beta's signups and password resets, so a free-tier custom SMTP provider (DEPLOYMENT.md's new Step
1b) is a real prerequisite before inviting anyone, not an optional nicety. Both of these are the
kind of fact that goes stale silently: the platform changed its defaults after this project's first
deployment plan was written, and the only way to catch that is to re-check the primary source
before deploying, not to trust a plan that "sounded right" when it was first written.

**Addendum from the final pre-launch hardening pass: a platform can have more than one
independent "new project, new default" change, and finding one doesn't mean you've found all of
them.** `00016_explicit_api_grants.sql` addressed Supabase's table/sequence Data-API grant change
(new tables stopped auto-granting `select`/`insert`/etc. to `anon`/`authenticated` as of mid-to-late
2026). This pass found a second, *completely separate* mechanism with the same shape: vanilla
Postgres grants `EXECUTE` on every newly created function to the `PUBLIC` pseudo-role (everyone,
including `anon`) by default, unrelated to the table-grant change and not fixed by `00016` at all.
Supabase's own project bootstrap is documented to already revoke this and grant `EXECUTE`
explicitly -- meaning it was almost certainly never actually a live exposure on the real hosted
project -- but "the platform almost certainly already handles this" was exactly the same reasoning
that turned out to be wrong for the table-grant case eight months earlier, so this pass made it
explicit (`00018_function_execute_hardening.sql`) rather than trust the assumption a second time.
The transferable habit: when a platform changes one default, go looking for siblings of that
default instead of assuming the one you found is the only one -- "Postgres function EXECUTE" and
"Postgres table SELECT/INSERT/UPDATE/DELETE" are governed by genuinely different ACL mechanisms
(`PUBLIC` pseudo-role vs. per-role Data-API exposure), so fixing one tells you nothing about the
state of the other.

**Addendum: a key a function has always read successfully can still be worth hardening before it
stops working.** `supabase/functions/delete-account/index.ts` read
`Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!` -- the `!` is a TypeScript compile-time assertion with
zero runtime effect; if that variable were ever actually unset, this would silently become
`createClient(url, undefined)`, failing deep inside `supabase-js` with a confusing error instead of
a clear one at the point of the real problem. Supabase now also injects modern
`SUPABASE_PUBLISHABLE_KEYS`/`SUPABASE_SECRET_KEYS` (JSON dictionaries) alongside the legacy
singular variables, with the legacy ones flagged "legacy" on Supabase's own docs and no removal
date confirmed. The fix reads the modern variable first, falls back to the legacy one, and throws
an explicit, readable error if neither is present -- changing only where the key comes from, never
the authentication logic that uses it (the caller's own JWT is still verified via
`callerClient.auth.getUser()` before the secret-key client does anything privileged). Verified
end-to-end against the local stack, not just read: `supabase stop && supabase start` (Edge Runtime
does not hot-reload a function it has already served -- see this module's main account above) then
`tests/e2e/settings-account.spec.js` passing both its cases.

## 10. Hosted-beta usability findings: route guards, lesson pedagogy, and a seed/migration timing trap

**The problem.** Real beta usage surfaced two usability gaps that no earlier audit caught, because
both only show up once a real confirmed user exists and clicks around rather than when reading the
schema: (1) a confirmed, logged-in user could land straight on the dashboard without ever completing
onboarding, with no course and no way to discover one from the Learn page; (2) assessment questions
were shown only in German, with no accommodation for a true beginner who cannot yet parse the
question's own instructions, let alone answer them.

**Files.** `supabase/migrations/00020_onboarding_completion_and_explanation_language.sql`,
`00021_lesson_pedagogy_stages.sql`, `00022_assessment_types_and_practice_content.sql`,
`00023_lesson_teach_demonstrate_content.sql`; `src/hooks/use-require-auth.js`;
`src/components/providers/auth-provider.jsx`; `src/app/(app)/learn/page.js`;
`src/lib/queries/curriculum.js`; `src/components/exercises/exercise-runner.jsx`; `src/lib/grading.js`;
`src/app/(app)/assessments/page.js`.

**Finding 1: "signed in" and "finished onboarding" were indistinguishable states.** Nothing in the
schema ever recorded "this user completed onboarding" as its own fact -- `learner_preferences` is
auto-created with defaults by `handle_new_user()` at signup, so a user who never touched onboarding
and one who deliberately kept every default look identical from the columns alone. The fix added an
explicit `learner_preferences.onboarding_completed_at timestamptz`, set once by the onboarding form
on submit, and read by a new `requireOnboarding` option on `useRequireAuth` that redirects to
`/onboarding` only on a confirmed `false` (never on `null`, which is the brief in-flight state while
the session's `learner_preferences` row is still being fetched -- see `auth-provider.jsx`'s
`loadProfile`). **The transferable lesson:** when a route guard needs to distinguish "never did X"
from "did X with the default settings," check whether the schema can actually tell the two apart
before writing the guard -- usually it can't, and the fix is a new explicit flag, not cleverer logic
over the columns that already exist.

**Finding 2: a flat list of graded exercises is not the same as teaching.** Every lesson already had
post-answer `explanation` text, but that only ever appeared *after* a graded attempt -- nothing
introduced the grammar point beforehand. The fix added a `stage` taxonomy to `exercises`
(`teach` -> `demonstrate` -> `guided_practice` -> `independent_practice` -> `assessment`, the last
being a lesson's own concluding check, not the separate cross-lesson `assessments` table) and a new
non-gradable `explanation` exercise `type` to hold real teach/demonstrate content, placed first in
every published week's exercise list. **Deliberately scoped:** `recommended_after_week` on the
separate `assessments` table is documentary only, never an access gate -- the brief asked to
"recommend... and show prerequisites," not to block access, and a hard gate would have been a
bigger behavioral change than asked for.

**Finding 3 (the one with the real "gotcha"): `npx supabase db reset` runs every migration *before*
`seed.sql`, not after.** Migrations 00021 and 00023 backfill/insert into curriculum rows that, on
the real hosted project, were created long ago by a seed run that already happened -- so they
correctly find and fix that data when eventually pushed to production. But a fresh local
`db reset` runs the same migrations against empty tables first, then runs `seed.sql` -- so the
migrations' `UPDATE ... where ...` and `if v_lesson_id is null then continue` guards find nothing,
silently no-op, and `seed.sql`'s own un-updated `INSERT`s then populate the new `stage` column with
nothing but its bare schema default. Confirmed directly: a `psql` query against `exercises` after a
full local reset showed every Week 1 exercise at `stage = 'independent_practice'` (the column
default) and neither new `explanation` row present at all, even though the migrations looked
correct on paper. **The fix was architectural, not a bug fix to the migrations:** `seed.sql` itself
was rewritten to include the new `stage` values and the teach/demonstrate `explanation` rows
directly, inline, for all six published weeks, so a fresh/local/future-disposable environment gets
correct content from seeding alone; migrations 00020-00023 remain exactly correct as one-time,
idempotent retroactive fixes for the one database where seed.sql already ran, long before they
exist. **The transferable lesson:** a migration that assumes "the data this needs already exists"
is a claim about *that specific database's history*, not about migrations in general -- it is
correct for the one production database whose timeline it was written against, and silently wrong
for any environment (local reset, a disposable staging copy, a future reseed) that replays migrations
and seed data in the order the tooling actually uses, which is migrations first. Always check that
order for the specific tool in use (`supabase db reset`'s own CLI output lists it) rather than
assuming "seed, then migrations" because that is the more intuitive mental model.

**Finding 4: a resolved product-requirement contradiction should be checked, not guessed.** The
original brief said "Support English and Bangla explanations for beginners," but a clarifying
answer said "we only keep english not bangla." Rather than silently picking one reading, asking a
direct follow-up ("should explanations support English only, or English and Bangla?") got an
authoritative "English only" -- which is now reflected everywhere the choice touches: the
`profiles.preferred_explanation_language` CHECK constraint was narrowed from `('en','bn','de')` to
`('en','de')` (with existing `'bn'` rows normalized to `'en'` first), the `EXPLANATION_LANGUAGES`
UI constant dropped `'bn'`, and `assessment_questions.prompt_en` carries only an English-phrased
version of each question's framing (never the German vocabulary/tasks themselves) alongside the
original `prompt`. **The transferable lesson:** when a scoping answer appears to contradict the
original brief, ask about the contradiction directly rather than inferring which one is "probably"
right -- guessing wrong here would have meant building and testing a whole extra language's content
for nothing.

**Exercise.** Deliberately break the ordering assumption: comment out `seed.sql`'s new
`explanation` rows for one week only, run `npx supabase db reset`, and confirm (a) migration 00023
still finds `v_lesson_id is not null` for every other week but silently no-ops for the one you broke
(since its own `seed.sql` insert never ran, so the lesson row and its exercises are otherwise
normal, just missing those two rows) and (b) nothing in the test suite catches the gap unless a test
specifically asserts an `explanation`-type exercise exists first in that lesson's list -- a good
illustration of why "the migration is correct" and "the local environment under test is correct"
are genuinely different claims that both need their own verification.

## 11. Beginner Learning Experience milestone: a controlled-input bug, a GUC-gated trigger, and a missing test-cleanup hook

**The problem.** Hosted-beta testing of the exercises themselves (not just the surrounding
onboarding/pedagogy flow from section 10) surfaced that multiple-choice options never visibly
showed as selected, that lesson completion trusted the client completely, and that the component
test suite had been silently corrupting itself.

**Files.** `src/components/exercises/exercise-runner.jsx`, `src/components/ui/radio-group.jsx`,
`src/lib/grading.js`, `supabase/migrations/00030_lesson_mastery_system.sql`, `tests/setup.js`.

**Finding 1: a Radix `RadioGroup`'s `value` prop is compared by strict equality against strings,
and nothing enforces that at the type level.** `MultipleChoice`'s selection state was stored as a
`Number` (`setChoice(Number(v))`), then passed straight back in as `value={choice ?? ""}`. Radix's
`RadioGroupItem` always has a string `value` (`String(i)`), so `0 === "0"` is `false` -- Radix's
internal "is this item the selected one" check never matched, and no option ever got marked
`data-checked`/`aria-checked="true"`, even though the `onValueChange` callback fired correctly on
every click (so the bug was invisible in a quick manual "does clicking register" check, and only
showed up as "selecting an option visually does nothing"). Nothing in Radix's own types or this
project's own TypeScript-free JS setup catches a mismatched string/number comparison like this --
it fails silently at the `===`, not with a thrown error. **The fix and the transferable lesson:**
keep any state that is bound to a controlled Radix (or similarly string-keyed) component as a
string end-to-end through the whole component tree, and convert to the type the rest of your code
actually wants (here, `Number`, to match `correct_answer.index`) only at the one point where it
leaves that component's world -- the `onSubmit` call. Converting earlier reintroduces exactly this
class of bug every time.

**Finding 2 (the same shape as docs/SECURITY.md's admin-authorization rule, applied somewhere
new): "the client asserts it" is not "it is true."** `lesson_progress.status` could be set to
`'completed'`, with any `score`, by a plain client upsert -- structurally identical to the
`user_roles` self-promotion risk AGENTS.md rule 3 already guards against, just on a different
table. The fix introduces a pattern not used elsewhere in this codebase yet: a `BEFORE` trigger
that only lets a write through if the *current transaction* has flagged itself trusted via
`set_config('app.trusted_lesson_completion', 'true', true)` -- a Postgres GUC (configuration
variable), set with `is_local = true` so it only applies for the rest of the current transaction,
never leaking into any other session or even a later statement in the same connection pool
session. Only `complete_lesson()`, a `SECURITY DEFINER` function, ever sets it, and it does so
immediately before its own write, inside the same function call -- a client cannot set this GUC
itself (there is no RPC or policy that exposes `set_config` to `authenticated`), so there is no way
to "unlock" the trigger from outside that one function. **The transferable lesson:** when a
SECURITY DEFINER RPC needs to make exactly one specific write that a trigger should otherwise
block from everywhere else, a transaction-scoped GUC is a smaller, more auditable mechanism than
either loosening the trigger's own condition (which would weaken it for every caller) or trying to
detect "am I being called by that RPC" structurally (which Postgres has no direct way to do).

**Finding 3: a test-cleanup hook silently never ran, and the failure looked like a selector bug at
first.** `@testing-library/react`'s automatic `afterEach(cleanup)` only self-registers when it
detects a *global* `afterEach` (i.e. `test.globals: true` in the Vitest config, or Jest's default
globals). This project's `vitest.config.js` does not set `globals: true` -- every test file imports
`afterEach` explicitly from `"vitest"` instead -- so that auto-registration never fired, and
`tests/setup.js` never added an explicit one of its own either. The result: every `render()` call
across every test in a file left its DOM mounted for the *next* test in that file, so
`screen.getByRole("button", { name: "Submit" })` started failing with "found multiple elements"
once a second exercise-runner test in the same file rendered a second `ExerciseRunner`. The error
message pointed at the query, not at the real cause, which made it look like a `getByRole`
specificity problem rather than a global test-isolation gap. **The fix:** one explicit
`afterEach(() => cleanup())` in `tests/setup.js`. **The transferable lesson:** "multiple elements
found" from a testing-library query, in a suite with more than one `render()` per file, is worth
checking against the test harness's own cleanup configuration before assuming the selector itself
is wrong -- especially in any project that does not enable `globals: true`, where testing-library's
"automatic" cleanup is not actually automatic.

**Deliberately scoped, not fixed:** a blanket ASCII-substitution grading rule (`ue`/`oe`/`ae`/`ss`
for `ü`/`ö`/`ä`/`ß`) was considered and rejected in favor of per-exercise `accepted` array entries
(see docs/CURRICULUM.md) -- the transferable reasoning there is that a normalization applied
uniformly across a grading engine can silently accept a *different, wrong* word that happens to
collide under that normalization, which a human reviewing one exercise at a time would never do by
accident.

**Exercise.** Find the other place in this codebase where a Radix (or any string-keyed controlled)
component's value is compared against application state, and check whether that state is kept as
the same type all the way through, the way `MultipleChoice`/`Comprehension` now are -- the
assessments page's own `RadioGroup` (`src/app/(app)/assessments/page.js`) already does this
correctly (`String(responses[q.id] ...)`); confirm you can explain *why* it was already safe there,
specifically, before assuming every RadioGroup in the app needs the same fix.
