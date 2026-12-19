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
