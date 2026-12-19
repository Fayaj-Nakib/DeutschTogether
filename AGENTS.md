<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Project-specific agent guidance

DeutschTogether is a static-export Next.js SPA on top of Supabase. Before changing anything, read
`docs/ARCHITECTURE.md` and `docs/DATABASE.md`.

Rules for agents working in this repo:

1. **No server-only Next.js features.** `next.config.mjs` sets `output: "export"`. Do not add
   Route Handlers, Server Actions, middleware, or anything else that needs a Node server at
   request time -- it will silently break the static-hosting deployment story. All data access
   goes through the Supabase browser client (`src/lib/supabase/client.js`).
2. **Every table needs RLS *and* an explicit Data-API grant.** A new table without Row Level
   Security enabled and explicit policies is a bug. Follow the patterns in `supabase/migrations/`:
   owner-only tables use `user_id = auth.uid()`; shared/group tables use the `is_group_member()` /
   `is_group_owner()` / `is_admin()` SECURITY DEFINER helpers from `00001_extensions_and_helpers.sql`
   and `00006_groups.sql` to avoid recursive-policy bugs. RLS is not the first gate Postgres
   checks -- a plain table-level `GRANT` is, and this hosted project's Supabase defaults do *not*
   auto-grant one to a new table (see `00016_explicit_api_grants.sql` and docs/SECURITY.md's
   "Deployment-compatibility audit" section for why). Every new table's migration must also
   include its own explicit `grant select/insert/update/delete ... to authenticated` (matching
   exactly what its own RLS policies allow, never more -- `anon` almost certainly gets nothing,
   and `service_role` gets a blanket grant already in `00016`) and, if the table's RLS policies
   call a new SECURITY DEFINER helper function, an explicit `grant execute ... to authenticated`
   on that function too.
3. **Never add a self-service path to admin.** `user_roles` has no client-writable INSERT/UPDATE
   policy. Promotion only happens through `promote_to_admin()`, callable only by an existing
   admin. Do not "simplify" this.
4. **Migrations are append-only.** Don't edit an already-applied migration file; add a new
   numbered one, the same way `00011_fix_study_groups_select.sql` and
   `00012_fix_invitation_token_default.sql` fixed bugs found by the RLS test suite.
5. **Run the RLS integration tests after any schema or policy change**:
   `npx supabase db reset && npm run test` (see `docs/TESTING.md`). This project's own history
   includes two real authorization bugs that this test suite caught before they shipped --
   treat a red RLS test as a blocker, not something to loosen policies to pass.
6. **Original content only.** Curriculum text in `supabase/seed.sql` must stay original;
   `curriculum_resources` rows link to outside providers (DW, Goethe-Institut, etc.) rather than
   reproducing their material.

