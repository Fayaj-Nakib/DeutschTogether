# Visual exploration and selection

This follow-up closes the missing rendered Phase B deliverable. The original report described alternatives but retained no renderable alternatives. These prototypes are independent design studies with explicitly labelled illustrative data; they never connect to Supabase and never become production UI.

Open [the interactive studies](concepts/index.html). Each includes a dashboard, lesson player, answer feedback, and mobile navigation. Reproduce the desktop/mobile PNGs with `node scripts/render-design-concepts.mjs`.

| Criterion | A: Modern Learning Atelier | B: Language studio | C: Field notes |
|---|---|---|---|
| Distinctiveness | Editorial serif, warm paper, restrained clay accents | Crisp blue, sans-serif, horizontal desktop navigation | Monochrome notebook, ruled lists, yellow annotation |
| Coherence | Same rhythm and materials across task, lesson and navigation | Consistent rounded workspaces, fewer typography contrasts | Strong printed-page metaphor throughout |
| Educational effectiveness | Clear hierarchy from recommendation to reason to action | Excellent scanning, but equal panels compete | Strong reading focus; activity boundaries less obvious |
| Cognitive load | Moderate density with explicit next step | Compact but more dashboard-like | Low decoration, more reliance on text |
| Mobile usability | Persistent labelled destinations; generous reading width | Floating navigation uses extra screen space | Compact navigation, less visual separation from content |
| Accessibility | Solid surfaces, distinct focus and answer feedback | Strong contrast; consistent controls | High text contrast; boundaries need care |
| Performance | CSS, system-font prototype; production uses existing hosted fonts | CSS only, no blur required | Smallest surface/effect cost |
| Maintainability | Fits the existing tokens/components; lowest migration cost | Requires new desktop navigation and composition conventions | Requires alternative form and interaction conventions |

**Selection: A, Modern Learning Atelier.** It remains the strongest direction after actual visual comparison: a language-learning identity rather than a business dashboard, legible long-form German, clear action hierarchy, and compatibility with the already-implemented design system. Keep its editorial typography and solid surfaces; do not blend the blue studio or yellow notebook styling into production.

Refinements to carry forward: show the planner recommendation before secondary statistics; keep one primary activity, use explicit “why this” text, preserve learner evidence distinctions, give the lesson a quiet reading width, and ensure narrow mobile navigation and forms never overflow. Alternatives are evaluated qualitatively, not with invented user-research scores. No reference screenshots accompanied the attached text in this turn; no visual reference comparison is claimed.
