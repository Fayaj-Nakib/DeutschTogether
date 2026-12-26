# Hosting evaluation: Netlify vs Cloudflare Pages — 26 December 2026

Research and planning only. No DNS, hosting setting, deployment or Netlify connection was changed.
Supabase remains the backend. The Netlify account dashboard (actual plan, usage, billing model) was
**not** accessible to this review, so the plan in use is **unknown** and both Netlify billing
models are analysed.

## What is being hosted

- `next.config.mjs` → `output: "export"`: 20 prerendered static routes, no server runtime.
- Measured export (local build, 26 Dec 2026): **141 files, 3.3 MB** on disk; all text assets
  **≈ 735 KB gzipped**; the learn route's first load ≈ **348 KB JS + 18 KB CSS + 4 KB HTML** gzipped;
  a later in-app navigation fetches ≈ 5–10 KB (HTML/RSC payload). Hashed `/_next/static/*` assets are
  cached immutably (`netlify.toml`) and the PWA service worker (`public/sw.js`) caches the app shell.
- All learner data traffic goes browser → Supabase directly; it never touches the static host.

## Verified official limits (read 26 Dec 2026)

| | Netlify — credit-based Free | Netlify — legacy Free | Cloudflare Pages — Free |
|---|---|---|---|
| Who is on it | Accounts created **on/after 4 Sep 2025** | Team accounts opened **before 4 Sep 2025** (no action required; switching to credits is one-way) | Any account |
| Monthly allowance | **300 credits**, hard limit, no top-up, no rollover | **100 GB** bandwidth (hard limit), **300 build min** (hard limit) | Static requests "free and unlimited"; no bandwidth figure published |
| Production deploy | **15 credits** each (failed deploys, rollbacks, previews: 0) | Counts build minutes | **500 builds/month**, 1 concurrent, 20 min timeout |
| Bandwidth | **20 credits/GB** | within 100 GB | not metered for static assets |
| Requests | **2 credits / 10,000** | not separately metered | free/unlimited (static) |
| When exceeded | **All web projects paused** ("Site not available"); no new production deploys until next cycle or upgrade | Hard limit (behaviour on reaching it not stated on the page read) | Builds stop at the build cap; static serving is not request-capped |
| Files / size | No deploy file-count or size limit found in docs read | same | **20,000 files**/site, **25 MiB**/file |
| Custom domain + HTTPS | Included on Free | Included | 100 custom domains/project; apex requires the zone on Cloudflare DNS; subdomain via CNAME |
| Headers/redirects | `netlify.toml`, `_headers`, `_redirects` | same | `_headers` (100 rules), `_redirects` (2,000 static + 100 dynamic) |
| Env vars | Build-time (UI or `netlify.toml`) | same | Build-time (plus runtime for Functions only) |
| Strategic note | — | — | Cloudflare's Pages overview now says "For new static sites … start with Cloudflare Workers" (Workers static assets). No deprecation/sunset of Pages is stated. |

Sources: [Netlify pricing](https://www.netlify.com/pricing/),
[credit-based plans](https://docs.netlify.com/manage/billing/billing-for-credit-based-plans/credit-based-pricing-plans/),
[how credits work](https://docs.netlify.com/manage/billing/billing-for-credit-based-plans/how-credits-work/),
[credit billing FAQ](https://docs.netlify.com/manage/billing/billing-for-credit-based-plans/billing-faq-for-credit-based-plans/),
[legacy plans](https://docs.netlify.com/manage/billing/billing-for-legacy-plans/legacy-pricing-plans/),
[Netlify file-based config](https://docs.netlify.com/build/configure-builds/file-based-configuration/),
[Pages limits](https://developers.cloudflare.com/pages/platform/limits/),
[Pages Functions pricing](https://developers.cloudflare.com/pages/functions/pricing/),
[Pages headers](https://developers.cloudflare.com/pages/configuration/headers/),
[Pages redirects](https://developers.cloudflare.com/pages/configuration/redirects/),
[Pages build configuration](https://developers.cloudflare.com/pages/configuration/build-configuration/),
[Pages custom domains](https://developers.cloudflare.com/pages/configuration/custom-domains/),
[Next.js static export on Pages](https://developers.cloudflare.com/pages/framework-guides/nextjs/deploy-a-static-nextjs-site/),
[Pages overview](https://developers.cloudflare.com/pages/),
[Pages → Workers migration](https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/).
Not verified: Netlify per-deploy file limits; legacy-Free behaviour at its hard limit; Cloudflare
GitHub-integration details and build image/Node version.

## Capacity estimate (assumptions stated; not measured traffic)

Per **active** learner per month: 12 sessions; 15 in-app navigations per session at ≈ 10 KB;
one full shell download (≈ 0.75 MB) on first visit plus once after each production deploy;
**4 production deploys per month**; ≈ 40 requests per cold load, 2 per navigation. This gives
≈ **6 MB and ≈ 700 static requests per learner-month** (deliberately conservative — the service
worker and HTTP cache reduce both). Supabase usage is separate and not included.

Netlify credit Free = 4 × 15 deploy credits **(60, fixed)** + learners × (0.006 GB × 20 + 700/10,000 × 2) ≈ 60 + 0.26 × learners.

| Active learners | Bandwidth/month | Requests/month | Netlify credits (of 300) | Netlify legacy Free | Cloudflare Pages Free |
|---:|---:|---:|---:|---|---|
| 10 | 0.06 GB | 7k | ≈ 63 | well within | well within |
| 50 | 0.3 GB | 35k | ≈ 73 | well within | well within |
| 100 | 0.6 GB | 70k | ≈ 86 | well within | well within |
| 500 | 3 GB | 350k | ≈ 190 | well within | well within |
| 1,000 | 6 GB | 700k | **≈ 320 → exceeds 300: every site paused** | within (6 of 100 GB) | well within |

The dominant credit cost is **deploy frequency, not learners**: 20 production deploys alone use all
300 credits. At 10 deploys/month the credit-Free ceiling drops to roughly 575 active learners; a
burst of fixes can pause the site regardless of traffic.

## Recommendation

1. **Stay on Netlify for now; do not migrate yet.** At the current scale (single-digit active
   learners per the 26 Dec preflight) every option is far within limits, and migration risk
   (DNS, auth redirect URLs, PWA cache behaviour) outweighs any benefit today.
2. **First, find out which Netlify plan the account is on** (Team settings → Billing). If it is
   **legacy Free**, there is no near-term capacity concern; do not switch it to credits (one-way).
   If it is **credit-based Free**, batch production deploys (use Deploy Previews, which cost 0
   credits) and set a usage alert, because exhaustion pauses the whole site.
3. **Prepare Cloudflare as the scale/risk option**, triggered by any of: credit-based plan with
   > ~300 active learners or frequent deploys, a pause incident, or a need for a paid tier. Given
   Cloudflare's own guidance, evaluate **Workers static assets** alongside Pages for a new project;
   both serve this export without Functions, so request billing does not apply.
4. Independent of host: add security headers (this repo currently sets none) — e.g.
   `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`,
   `X-Frame-Options: DENY` / `frame-ancestors 'none'`, `Permissions-Policy`, and a CSP allowing
   `connect-src` to the Supabase URL. Test the CSP in report-only mode first (Next inline scripts).

## Proposed Cloudflare Pages staging configuration (not created)

- Project: new Pages project connected to the GitHub repository, **production branch set to a
  non-production branch** (e.g. `staging`) so nothing reaches users; served only at
  `<project>.pages.dev`. No custom domain, no DNS change.
- Build: command `npm run build`, output directory `out`, `NODE_VERSION=22` (match
  `netlify.toml`).
- Environment variables (build-time): `NEXT_PUBLIC_SUPABASE_URL`,
  `NEXT_PUBLIC_SUPABASE_ANON_KEY` pointing at a **staging Supabase project**, never production
  learner data, never a service-role key.
- `public/_headers` (Cloudflare and Netlify both read it):
  ```
  /_next/static/*
    Cache-Control: public, max-age=31536000, immutable
  /sw.js
    Cache-Control: no-cache
  /*
    X-Content-Type-Options: nosniff
    Referrer-Policy: strict-origin-when-cross-origin
  ```
- Routing: Pages serves `/<route>` from `<route>.html` and a root `404.html`; verify there is
  no SPA fallback rewrite (same reasoning as `netlify.toml`).
- Supabase Auth (staging project): add `https://<project>.pages.dev` to Site URL/redirect
  allow-list so confirmation and password-reset links work.

## Migration checklist (for a later, separately approved change)

1. Confirm current Netlify plan, usage and all site environment variables; export them.
2. Create the staging project above; run the full E2E suite against it with `E2E_BASE_URL`
   (staging Supabase only); verify PWA install/update, offline shell, 404, deep links
   (`/learn?lesson=…`), auth email links and password reset.
3. Verify headers with `curl -I` for HTML, `/_next/static/*` and `sw.js`.
4. Lower the DNS TTL for `deutsch.fayajnakib.com` 24–48 h ahead.
5. Add the production domain to Supabase Auth redirect URLs **before** cutover (keep Netlify's).
6. Build production on Cloudflare with production env vars; compare the built files to Netlify's.
7. Cut over by changing the single CNAME; keep Netlify connected and deployed.
8. Monitor sign-in, sign-up confirmation, lesson saves and service-worker update for 48 h.
9. Only after a stable period, consider disconnecting Netlify (separate approval).

## Rollback plan

Netlify stays deployed and untouched throughout. Rollback = point the CNAME back to Netlify
(propagation bounded by the lowered TTL). Supabase is unchanged, so no data migration is involved.
Because the service worker caches the shell per origin and the hostname does not change,
users keep working; a new deploy on either host updates the hashed assets. Keep both hosts'
redirect URLs in Supabase Auth until the decision is final.
