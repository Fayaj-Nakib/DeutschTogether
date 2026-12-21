# Design system: "Modern Learning Atelier"

This documents the visual identity introduced in the 2026-12-21 UI/UX
transformation, replacing the earlier stock-shadcn forest-green baseline
(PRD section 15's original palette). Read this before styling anything new;
it explains *why* the tokens are shaped the way they are, not just what
they are.

## Direction and rationale

Three directions were evaluated before implementation:

1. **Glassmorphism dashboard** (heavy frosted panels, floating sidebar) --
   rejected. Large blurred surfaces are expensive on budget Android
   (section 13's performance budget) and tend to reduce text contrast,
   which cuts against WCAG AA. It also reads as generic fintech-dashboard,
   not an educational product.
2. **Playful/gamified** (bright colors, mascot, badges, streak animations)
   -- rejected. This audience is self-paced adult learners studying with
   people they already know; the brief explicitly asks to avoid excessive
   gamification and fabricated achievement signals, and the existing
   landing-page copy already reads as calm and serious, not playful.
3. **Modern Learning Atelier** (selected) -- warm ivory/forest-ink base, one
   reserved terracotta accent, an editorial serif paired with the existing
   humanist sans, flatter bordered surfaces instead of heavy shadow/blur,
   restrained glass on exactly one small floating surface. Distinctive
   without new paid assets, cheap to render, and matches an educational
   (not SaaS-dashboard) tone.

## Tokens (`src/app/globals.css`)

All colors are defined as CSS custom properties in OKLCH, consumed through
Tailwind's `@theme inline` block so every `bg-primary`, `text-muted-foreground`,
etc. utility already uses them -- changing a page's visual language is a
token change, not a per-component rewrite.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--background` | warm ivory | deep graphite-forest | page background |
| `--foreground` | forest ink | warm parchment | body text |
| `--primary` | deep forest | sage (lighter, for AA contrast at low luminance) | primary actions, active nav |
| `--terracotta` / `--terracotta-foreground` | clay orange / ivory | lighter clay / dark ink | the *one* reserved accent -- primary CTAs, due-review badges, mistake markers |
| `--gold` | muted gold | brighter gold | reserved for future streak/review signals; not yet wired into a component |
| `--card`, `--border`, `--muted` | ivory-tinted neutrals | warm dark neutrals | surfaces and dividers |

The dark theme is a **separate, hand-tuned palette**, not an inverted
light theme: it shifts `--primary` to a lighter sage (a dark-mode-inverted
forest-ink would fail contrast against a dark background), and every hue
stays on the same warm family rather than going cool/slate.

Radius scale was tightened (`--radius: 0.5rem`, down from `0.625rem`, with
smaller multipliers across `--radius-sm`..`--radius-4xl`) for a more precise,
editorial feel versus the previous blobbier shadcn defaults.

## Typography

- **Geist Sans** (unchanged) -- UI text, body copy, form labels.
- **Fraunces** (new, `next/font/google`, self-hosted at build time -- no
  runtime Google request) -- display headings and German example sentences.
  Loaded as a single variable font (`weight: "variable"`, `axes: ["opsz"]`)
  rather than multiple static weight files, to keep the added font payload
  small. Subsetted to `latin` + `latin-ext` so German umlauts and ß render
  correctly.
- Applied via `--font-display` → `.app-content h1`, `.page-intro h1`, and
  the `.text-serif-de` utility (italic, for German phrases shown as content
  rather than UI chrome, e.g. the practice flashcard front/back).
- Every page's `<h1>` should be a bare `<h1>` (no `text-2xl font-bold`
  override) so it inherits this rule. If you add a new page, don't
  re-introduce a manual heading size -- that was the exact inconsistency
  this redesign removed from vocabulary/groups/assessments/progress/
  resources/settings/admin/learn.

## Surfaces

- `.atelier-panel` -- the default bordered surface (replaces ad hoc
  `rounded-xl bg-secondary p-4` one-offs). Flat background + 1px border +
  `--radius-xl`, no shadow.
- `.atelier-rule` -- a top border, for separating stacked items within one
  panel without nesting another card.
- `.atelier-index` -- small tabular-numeral index marks (`01`, `02`...) in
  the display font and terracotta, used for landing-page steps and Learn's
  unit numbering.
- `.atelier-glass` -- the **one** permitted glass surface: `backdrop-filter:
  blur(14px)`, used only by the mobile bottom nav (a small, fixed-size,
  non-scrolling element). Do not add a second large glass surface; it was
  deliberately kept to one instance for the performance budget.

## Components

- `src/components/brand/logo.jsx` -- `<Logo>` (full wordmark) and
  `<LogoMark>` (icon only, `currentColor`-based so it recolors correctly
  on both the ivory background and the dark primary auth panel). Replaces
  the placeholder tree emoji everywhere.
- `src/components/brand/auth-layout.jsx` -- shared split-screen chrome for
  login/signup/forgot-password/reset-password. Brand panel on `lg+`, single
  column below. Wraps existing `<Card>` content; does not alter any form
  logic, field ids, or validation.
- `src/components/nav/app-shell.jsx` -- desktop sidebar (unchanged
  structure, new tokens) plus a new mobile bottom tab bar (Today/Learn/
  Practice/Groups/More). The bottom bar is hidden whenever the full nav
  sheet is open, both so a screen reader never sees two "Learn" links at
  once and so Playwright's `getByRole("link", { name: "Learn" })` stays
  unambiguous after `openNavIfMobile()`.
- shadcn primitives in `src/components/ui/` were **not** rewritten; they
  already consume the token layer, so the visual refresh reaches every
  page that uses `<Card>`, `<Button>`, `<Badge>`, `<Progress>`, etc.
  without per-component changes.

## Motion

- `@keyframes card-reveal` (globals.css) -- a short scale/opacity/rotateX
  reveal used by the practice flashcard when it flips, keyed on
  `flipped` so it replays each flip.
- All animation/transition durations are forced to ~0 under
  `prefers-reduced-motion: reduce` by an existing global rule -- new
  animations don't need their own reduced-motion override as long as they
  use `animation`/`transition`, not `requestAnimationFrame`.

## Icons and PWA assets

- `public/icons/icon.svg` / `icon-maskable.svg` -- the brand mark, full-
  bleed and safe-zone-inset respectively. `npm run icons` regenerates the
  PNGs (`scripts/generate-icons.mjs`); the maskable source is now actually
  used for the maskable target (previously the script defined an unused
  `padding` flag and generated an identical, non-inset image for it).
- `public/manifest.webmanifest` and `viewport.themeColor`
  (`src/app/layout.js`) updated to the new ivory/forest-ink pair.
- `public/sw.js`'s `CACHE_NAME` was bumped (v1 → v2): its `/icons/` fetch
  handler is cache-first on static (non-hashed) filenames, so an already-
  installed PWA would otherwise keep serving the old green icon forever.

## What to reuse, what not to reinvent

When adding a new screen: use `.page-intro` for the eyebrow/h1/dek block,
`.atelier-panel` instead of a one-off bordered div, the existing `<Card>`
family for anything list-like, and `text-terracotta`/`bg-terracotta` only
for the one primary action or urgency signal on the page -- it loses its
meaning if every button becomes terracotta. Don't add a second glass
surface, a second display-serif weight, or a new accent hue without
updating this document's rationale section first.
