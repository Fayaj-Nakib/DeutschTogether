import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(dirname, "./src"),
    },
  },
  test: {
    // Only 3 of this project's 26 test files ever call @testing-library/react's
    // render() (exercise-runner, german-char-keys, use-async-data -- confirmed by
    // grepping for render(/document./window. across tests/unit and tests/integration;
    // each of the 3 now also has a `// @vitest-environment jsdom` docblock comment
    // opting back in). The other 23, including every integration test, do real
    // Supabase-client/RLS/Edge-Function work and never touch the DOM. Defaulting
    // everything to jsdom made Vitest spin up 26 separate jsdom environments per full
    // run (its own reporter flagged this as 54% of total suite time) for no reason on
    // 23 of them -- real CPU contention that, under this machine's already-documented
    // resource pressure, was the actual cause of an intermittent timeout in
    // tests/integration/send-beta-invitation.test.js (a test that depends on a real
    // Edge Function cold-start + local SMTP round trip, both sensitive to CPU
    // starvation): it passed consistently and quickly in isolation, but intermittently
    // exceeded the 15s global timeout only when run as part of the full suite. Scoping
    // jsdom to only the files that need it removes that contention at its source,
    // rather than just raising the one test's timeout to paper over it.
    //
    // (environmentMatchGlobs was tried first but didn't reliably match on this
    // platform; the per-file docblock comment is Vitest's own documented override
    // and doesn't depend on glob-matching at all.)
    environment: "node",
    setupFiles: ["./tests/setup.js"],
    include: ["tests/unit/**/*.test.js", "tests/integration/**/*.test.js"],
    // Integration files share registration_settings. The open-registration
    // test must not run while the beta-gate test expects invitation-only access.
    fileParallelism: false,
    testTimeout: 15000,
  },
});
