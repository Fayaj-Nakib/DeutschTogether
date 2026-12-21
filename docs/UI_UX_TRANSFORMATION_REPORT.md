# DeutschTogether UI/UX Transformation — Consolidated Report

**Date:** 2026-12-21
**Scope:** Full-app visual and interaction redesign ("Modern Learning Atelier" direction), built on top of the existing Next.js 16 static-export SPA and Supabase backend. All work is local; nothing was pushed, deployed, or applied to hosted infrastructure.

---

## 1. Executive summary

The app was re-themed and re-laid-out end to end — landing, auth, onboarding, dashboard, learn/lesson player, practice (flashcards), grammar, vocabulary, groups, assessments, progress, resources, settings, and admin — under a single, deliberately chosen visual direction ("Modern Learning Atelier": warm ivory, forest-ink, terracotta, sage, gold). The redesign:

- Replaced the prior forest-green shadcn-default look with a genuinely separate light and dark palette, a self-hosted serif display face (Fraunces) paired with the existing Geist Sans/Mono, and a small set of reusable surface/typography primitives (`atelier-panel`, `atelier-index`, `text-serif-de`, `.atelier-glass`).
- Replaced the ad-hoc tree-emoji brand mark with a real vector logo (`src/components/brand/logo.jsx`) used consistently across the landing page, auth pages, app shell, and PWA icons.
- Restructured the dashboard from a flat identical-card grid into an asymmetric layout (dominant assignment panel + compact stat tiles + secondary progress panels), and gave the practice/flashcard flow a tactile flip animation and session progress bar.
- Added a dedicated mobile bottom navigation bar (glass surface, safe-area aware) alongside the existing sheet-based nav, shown only when the sheet is closed to avoid duplicate-accessible-name conflicts.
- Regenerated the app icon set and PWA manifest/service-worker cache version from the new mark.
- Found and fixed three real regressions this redesign introduced (color contrast, a Sonner-toast/click-blocking interaction, and a knock-on contrast issue in a shared Tabs component) — see §6.
- Did **not** touch Supabase schema, RLS policies, curriculum content, or any business logic (spaced repetition, mastery gating, competency tracking). No new tables, no new migrations.

All 185 unit/integration tests and all 76 Playwright E2E tests (chromium-desktop + mobile-viewport projects) pass against a fresh static-export production build as of the final commit (`1eb4255`).

---

## 2. Design direction

Three directions were weighed (documented in full in `docs/DESIGN_SYSTEM.md`):

1. **Glassmorphism-heavy** — rejected: expensive blur over large scrolling surfaces, contrast risk on translucent panels, and reads as "fintech dashboard" rather than a language-learning product.
2. **Playful/gamified** (badges, streak counters, mascot) — rejected: the brief explicitly asked to avoid fabricated stats and gamification, and the actual audience (adult self-directed learners, some via study groups) doesn't match a game-like register.
3. **Modern Learning Atelier** (selected) — warm, editorial, print-influenced: ivory/forest-ink/terracotta/sage/gold, a serif display face for headings and German example text, numbered rule-separated lists in place of boxed card grids where the content is a sequence rather than independent items, restrained motion.

The one glass surface kept in the whole app is the mobile bottom nav (`.atelier-glass`, `backdrop-filter: blur(14px)`) — deliberately scoped to a small, fixed, non-scrolling element rather than applied to any large scrolling surface, per the performance guidance in the brief.

---

## 3. What changed, by area

### Design system (`src/app/globals.css`, `docs/DESIGN_SYSTEM.md`)
- New OKLCH-based light and dark token sets — not a simple inversion; dark mode uses its own lighter sage primary (`oklch(0.78 0.1 140)`) for AA contrast at low background luminance, and its own terracotta/gold variants.
- `--radius` tightened from the shadcn default to a more restrained `0.5rem`.
- Component-layer classes: `.atelier-panel` (bordered content surface), `.atelier-index` (terracotta numbered-list numerals), `.text-serif-de` (display serif for German text), `.atelier-rule` (hairline separator), `.atelier-glass` (the one permitted blur surface).
- `.app-content h1` / `.page-intro h1` route through the new display font at a fluid `clamp(1.65rem, 3vw, 2.4rem)` size.

### Typography (`src/app/layout.js`)
- Added `Fraunces` (variable, optical-size axis, self-hosted via `next/font/google`) as `--font-display`, alongside the existing Geist Sans/Mono. No paid fonts, no external font CDN.

### Brand (`src/components/brand/logo.jsx`, `src/components/brand/auth-layout.jsx`)
- Real SVG wordmark/mark (overlapping dialogue bubbles) replacing the 🌳 emoji everywhere it previously appeared (landing header, auth pages, app shell, PWA icons).
- Shared `<AuthLayout>` split-screen chrome for login/signup/forgot-password/reset-password — a dark brand panel on `lg+`, single column below — wrapping the existing form logic unchanged.

### Landing page (`src/app/page.js`)
- Editorial hero typography, terracotta CTAs, feature list restructured from a boxed card grid into a rule-separated list (avoids the "identical card grid" pattern called out in the brief), real-content example panel ("Einen Kaffee, bitte.") pulled from the app's own A1 material rather than invented copy.

### Dashboard (`src/app/(app)/dashboard/page.js`)
- Asymmetric bento layout: dominant "Today's assignment" panel (terracotta CTA) beside a compact 4-tile stat grid, with secondary panels for competency progress, skill progress, recent mistakes, and upcoming partner sessions. All bindings are the pre-existing real data fields — no fabricated numbers.

### Learn / curriculum browser (`src/app/(app)/learn/page.js`)
- Unit numbering changed to terracotta `atelier-index` numerals (`01`, `02`, …) with a screen-reader-only "Unit" label; legend bar restyled to `atelier-panel`.

### Practice / flashcards (`src/app/(app)/practice/page.js`)
- Card wrapped in `atelier-panel` with a `card-reveal` flip animation on answer reveal, session `Progress` bar added, German vocabulary/example text set in `.text-serif-de`. Rating button labels and all existing interaction strings preserved.

### Grammar, vocabulary pages
- Grammar pattern cards: `atelier-panel` surface, terracotta-accented blockquote, German example text in `.text-serif-de`.
- Vocabulary word cards: German headword in `.text-serif-de` in place of a plain bold sans label.

### Groups, assessments, progress, resources, settings, admin
- Header pattern normalized app-wide (`eyebrow` + serif `h1`, consistent with every other route). These pages already inherit the redesigned `Card` primitive (ring instead of border, `font-heading` titles) from the base component layer, so no further structural change was needed or made — confirmed by direct inspection, not assumed.

### Mobile / PWA
- New `BottomNav` (Today/Learn/Practice/Groups + "More") rendered only while the existing nav `Sheet` is closed, avoiding duplicate-accessible-name collisions with the sheet's own links.
- App icon set regenerated from the new mark (`scripts/generate-icons.mjs`, fixed a pre-existing dead `padding` flag in the same pass); added a dedicated maskable-icon source SVG respecting the safe-zone.
- `manifest.webmanifest` colors updated to match; `sw.js` cache version bumped (`v1` → `v2`) so already-installed PWA users actually receive the new icons instead of serving stale cached ones forever.
- Removed five unused default Next.js SVGs (`file.svg`, `globe.svg`, `next.svg`, `vercel.svg`, `window.svg`) confirmed via grep to have no remaining references.

---

## 4. What was deliberately left unchanged

- All Supabase schema, RLS policies, and SECURITY DEFINER helpers — untouched.
- All business logic: spaced-repetition scheduling, mastery/competency gating, retention calculations, information-gap pairing — untouched, and not duplicated into presentation components.
- No new A1 curriculum content was written; existing curriculum strings are displayed as-is.
- `user_roles` / admin promotion path — untouched; no self-service admin path was added.
- Static export configuration (`output: "export"` in `next.config.mjs`) — no Route Handlers, Server Actions, or middleware were introduced.

---

## 5. Accessibility

- Target: WCAG 2.2 AA. Verified via `@axe-core/playwright` scans across all 10 authenticated routes plus landing/auth pages, both themes, both the `chromium-desktop` and `mobile-viewport` (Pixel 5) Playwright projects.
- `tests/e2e/interface-readiness.spec.js`'s "learner interfaces have accessible controls and fit the viewport" test requires **zero** axe violations of any impact level across all 10 app routes — this is the strictest test in the suite and is green on both projects as of the final run.
- Keyboard and focus-visible states were not modified from the existing shadcn/Radix primitives, which already handle this correctly.
- `prefers-reduced-motion` is respected by the existing global motion handling; the one added animation (`card-reveal` flip) is a short, simple opacity/transform transition, not a continuous or large-surface effect.

---

## 6. Regressions found during this work, and their fixes

Three real bugs were introduced by the redesign itself and caught by the project's own test suite — exactly the kind of thing `AGENTS.md` and the brief ask to treat as a blocker, not something to loosen tests to pass around. All three are now fixed and verified.

### 6.1 Terracotta contrast (WCAG AA)
`--terracotta` at `oklch(0.6 0.135 40)` measured 4.04:1 against its paired foreground/background (axe `color-contrast`, "serious" impact) on the landing/dashboard CTA buttons and the Learn page's unit numerals — short of the 4.5:1 AA minimum for normal text. Computed (via a hand-rolled OKLCH→sRGB→contrast-ratio script, no new dependency) that `L=0.54` clears 4.5:1 with real margin in both roles (5.22:1 as a button background, 4.99:1 as plain text), and applied that value. Dark-mode terracotta was separately verified to already have strong contrast (7.1–7.3:1) and was left unchanged.

### 6.2 Sonner toast blocking real clicks on mobile (not a geometry bug — a library behavior)
Several `mobile-viewport` E2E tests that sign up and complete onboarding started failing with a 90-second `locator.click` timeout on the onboarding wizard's "Next" button, logging "`<li data-sonner-toast> subtree intercepts pointer events`". Reading `node_modules/sonner/dist/index.mjs` directly showed the actual mechanism: Sonner's auto-dismiss timer is paused whenever `expanded` is true, and `onMouseMove` on the toast sets `expanded = true` — so a toast that visually overlaps the next click target stays alive indefinitely once pointer activity lands on it, regardless of its nominal `duration`. The fix applied is to not show a toast that a user is about to click through: the "Account created!" toast immediately before the onboarding redirect was removed (the wizard itself already confirms success), rather than chasing offset/duration values that don't address the underlying pause mechanism. A modest `mobileOffset` (64px, enough to clear the mobile bottom nav) was kept for toasts elsewhere in the app that aren't followed by an immediate rapid-click flow.

An earlier attempt at this same fix (shortening `duration` to 2600ms) was tried and reverted — it didn't fix the click-blocking issue (the pause mechanism is independent of duration) and introduced a second regression: a shorter duration made it more likely for an axe accessibility scan to catch the toast mid-fade-out, failing `color-contrast` on three otherwise-unrelated screens. Reverting to the library default duration fixed that regression immediately.

### 6.3 Tabs component contrast (knock-on effect of the new palette)
`interface-readiness.spec.js`'s full-route axe sweep caught the Vocabulary page's inactive tab label at 4.27:1 (shadcn's default `text-foreground/60`) against this app's new `--muted` tab-list background — short of 4.5:1 only because of the new palette's specific lightness values, not something the component itself got wrong. Fixed at the component level (`src/components/ui/tabs.jsx`, `/60` → `/70`, computed to clear 5.85:1 with margin) rather than patching each call site, since this is a shared primitive used in more than one place.

---

## 7. Verification

| Check | Result |
|---|---|
| `npm run lint` | clean |
| `npm run build` (static export) | succeeds, 17 static routes |
| `npm run test` (Vitest) | **185/185 passed** |
| `npm run test:e2e` (Playwright, chromium-desktop + mobile-viewport) | **76/76 passed** |
| Visual audit | 13 real screenshots captured against the static production build (landing light/dark/mobile, login mobile, onboarding, dashboard light/dark/mobile, learn, practice light/mobile, grammar, vocabulary) via a disposable Playwright script signing up a real test account through the actual UI flow — not fabricated mockups. Reviewed directly; no overflow, no broken layout, no leftover generic patterns found. |

The 76-test E2E figure was independently re-verified in this session (not taken on trust from an earlier report): a full clean run was executed after every fix, from a freshly rebuilt static export, immediately before the commit below.

---

## 8. Git history (this session)

- `6ce13f3` — Introduce "Modern Learning Atelier" design system and redesign core screens.
- `d211b74` — Apply editorial flashcard interaction and normalize page headers app-wide.
- `1eb4255` — Fix WCAG contrast and toast/click-blocking regressions from atelier redesign (the three fixes in §6, plus the grammar/vocabulary typography pass, icon/manifest/service-worker updates, and `docs/DESIGN_SYSTEM.md`).

Nothing was pushed to any remote, no deployment was triggered, and no hosted Supabase/Netlify/SMTP/DNS setting was touched, per the constraint given at the start of this work.

---

## 9. Known limitations / remaining opportunities

- The visual audit covered the most-trafficked routes (landing, auth, onboarding, dashboard, learn, practice, grammar, vocabulary) at two viewports and both themes; it did not exhaustively screenshot every route/theme/viewport combination (settings, admin, groups-detail, assessments-in-progress, progress, resources were reviewed by reading their source and confirming they already inherit the redesigned shared components, but were not individually screenshotted this session).
- No new automated visual-regression tooling was added — the project doesn't have one, and adding one was out of scope for this milestone.
- `docs/DESIGN_SYSTEM.md` documents the direction and tokens; a changelog/roadmap entry summarizing this milestone was not added to `docs/ROADMAP.md`, since that file tracks product-level roadmap items rather than implementation history — flag if you'd like one added.

---

## 10. Deployment readiness

The app builds cleanly as a static export and passes its full local test suite. Nothing in this round of work requires a server component, a new environment variable, or a schema change, so there is nothing additional to configure before a deploy beyond what was already required. No deploy was performed as part of this work, per the constraint to keep everything local until explicit approval.
