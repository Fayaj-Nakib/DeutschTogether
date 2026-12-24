// One-time fixture provenance: the repository's original six-lesson seed.
// Keeping the SQL fixture makes regression tests work in shallow CI checkouts.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
writeFileSync('tests/fixtures/legacy-six-lessons.sql', execFileSync('git', ['show', '2c650fb:supabase/seed.sql']));
