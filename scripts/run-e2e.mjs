// Prevents two Playwright E2E runs from executing concurrently against the
// same dev server. Running two `playwright test` processes at once against
// one shared `npm run dev` instance was the root cause of a real flake
// investigated during this project's build: both processes' Chromium
// instances intermittently reported "Target page, context or browser has
// been closed" -- resource contention between two simultaneous browser
// automation runs on the same machine, not a bug in the app or the tests.
// This wrapper takes an exclusive lock file for the duration of the run so
// a second invocation fails fast with a clear message instead of silently
// corrupting both runs' results.
import { existsSync, mkdirSync, openSync, closeSync, unlinkSync, writeSync } from "node:fs";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const lockDir = path.join(__dirname, "..", ".e2e-lock");
const lockPath = path.join(lockDir, "lock");

if (!existsSync(lockDir)) mkdirSync(lockDir, { recursive: true });

let fd;
try {
  // 'wx' = create exclusively, fail if it already exists.
  fd = openSync(lockPath, "wx");
  writeSync(fd, String(process.pid));
  closeSync(fd);
} catch (err) {
  if (err.code === "EEXIST") {
    console.error(
      "\nAnother E2E run appears to be in progress (lock file: " +
        lockPath +
        ").\n" +
        "Running two Playwright suites against the same dev server at once causes " +
        "real, intermittent 'browser has been closed' failures -- see docs/TESTING.md.\n" +
        "Wait for the other run to finish, or if it crashed without cleaning up, delete " +
        "the lock file manually and retry.\n"
    );
    process.exit(1);
  }
  throw err;
}

function releaseLock() {
  try {
    unlinkSync(lockPath);
  } catch {
    // already gone -- fine.
  }
}

const child = spawn("npx", ["playwright", "test", ...process.argv.slice(2)], {
  stdio: "inherit",
  shell: true,
});

child.on("exit", (code) => {
  releaseLock();
  process.exit(code ?? 1);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    child.kill(signal);
    releaseLock();
    process.exit(1);
  });
}
