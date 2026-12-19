import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

// Without this, @testing-library/react's auto-cleanup never fires here:
// it only self-registers via a global `afterEach`, which this project
// doesn't enable (tests import `afterEach` explicitly from "vitest"
// instead of using globals). Without an explicit cleanup, a render() in
// one test leaves its DOM mounted for the next test in the same file.
afterEach(() => {
  cleanup();
});
