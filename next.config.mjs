/** @type {import('next').NextConfig} */
const nextConfig = {
  // Static export: the whole app ships as prerendered HTML/JS/CSS with no
  // Node server required, so it can be hosted for free on any static host
  // (Cloudflare Pages, Netlify, GitHub Pages, Vercel static). All dynamic
  // behaviour comes from the Supabase client SDK (auth, Postgres via
  // PostgREST + RLS) and Supabase Edge Functions for privileged operations.
  output: "export",
  images: {
    unoptimized: true,
  },
  // The idle dev-mode route indicator (bottom-left by default) was found
  // overlapping real page content at the mobile E2E viewport and
  // intercepting a destructive-action button's click for its full
  // actionability-retry window -- see tests/e2e/settings-account.spec.js.
  // It never renders in the static-export production build either way, so
  // hiding it loses no production-relevant coverage. Compile/runtime error
  // overlays are unaffected (Next's own devIndicators docs).
  devIndicators: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
