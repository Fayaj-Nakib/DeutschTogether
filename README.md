# DeutschTogether

A free, non-commercial German learning web app for individual study and small private study
groups (A1 &rarr; B2). Built for two complete beginners learning together, their classmates
joining January 2027, and a private beta of roughly 2-100 learners.

No ads. No payments. No paid APIs. Designed to run at zero recurring infrastructure cost on a
static host + a free-tier Supabase project.

See `docs/` for the full write-up:

- [docs/PRD.md](docs/PRD.md) -- product requirements and what's in/out of scope for the MVP
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) -- how the static SPA + Supabase architecture works
- [docs/DATABASE.md](docs/DATABASE.md) -- schema, RLS model, naming decisions
- [docs/SECURITY.md](docs/SECURITY.md) -- auth, RLS, known limitations, verification results
- [docs/CURRICULUM.md](docs/CURRICULUM.md) -- curriculum structure, exercise content schema, SRS algorithm
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) -- local setup and deploying for free
- [docs/TESTING.md](docs/TESTING.md) -- how to run unit, integration and E2E tests
- [docs/ROADMAP.md](docs/ROADMAP.md) -- what's next

## Quick start (local development)

Requires Node.js 20+, Docker Desktop (for local Supabase), and no paid accounts of any kind.

```bash
npm install
npx supabase start          # starts local Postgres/Auth/Storage in Docker
cp .env.example .env.local  # fill in the URL + anon key that `supabase start` printed
npm run dev                 # http://localhost:3000
```

Run the tests:

```bash
npm run test          # Vitest: pure-logic unit tests + optional RLS integration tests
npm run test:e2e       # Playwright: full browser flows (needs the dev server + Supabase running)
```

## Tech stack

Next.js (JavaScript, static export) + React + Tailwind CSS + shadcn/ui, on top of Supabase
(PostgreSQL + Auth + Row Level Security + Edge Functions), validated with Zod, tested with Vitest
and Playwright, installable as a PWA.

## Status

Current curriculum recovery counts, release gates and deployment commands: [release readiness](docs/RELEASE_READINESS_2026-12-23.md). Changes are locally verified;
production deployment requires explicit approval.


This is a working MVP, not a finished product. See the final delivery report (shared separately)
and [docs/ROADMAP.md](docs/ROADMAP.md) for exactly what's implemented, what's a known limitation,
and what's deliberately out of scope for now.
