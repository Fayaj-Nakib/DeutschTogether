// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createElement } from "react";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AlphabetMatrix } from "@/components/teaching/teaching-blocks";

// Mocked speech synthesis. These tests verify playback *behaviour* (which
// text is requested, in which voice/language, highlighting, interruption).
// They cannot verify how a real voice pronounces anything; that needs
// listening on real devices (docs/INSTRUCTIONAL_QUALITY_AUDIT_2026-12-26.md).
class FakeUtterance {
  constructor(text) {
    this.text = text;
  }
}

function installSynth({ voices = [{ lang: "de-DE", name: "Anna", localService: true }] } = {}) {
  const synth = {
    spoken: [],
    current: null,
    listeners: {},
    getVoices: () => voices,
    addEventListener(type, fn) {
      this.listeners[type] = fn;
    },
    removeEventListener() {},
    speak(u) {
      this.spoken.push(u);
      this.current = u;
      queueMicrotask(() => u.onstart?.());
    },
    cancel() {
      const u = this.current;
      this.current = null;
      if (u) u.onerror?.({ error: "interrupted" });
    },
    finish() {
      const u = this.current;
      this.current = null;
      u?.onend?.();
    },
    fail() {
      const u = this.current;
      this.current = null;
      u?.onerror?.({ error: "synthesis-failed" });
    },
  };
  window.speechSynthesis = synth;
  window.SpeechSynthesisUtterance = FakeUtterance;
  return synth;
}

const tile = (char) => screen.getByRole("button", { name: `Letter ${char}. Play German pronunciation` });
// Voices resolve asynchronously; tiles are disabled until a German voice is confirmed.
const ready = () => waitFor(() => expect(tile("A")).toBeEnabled());

describe("AlphabetMatrix", () => {
  let synth;
  beforeEach(() => {
    synth = installSynth();
  });
  afterEach(() => {
    delete window.speechSynthesis;
    delete window.SpeechSynthesisUtterance;
  });

  it("renders exactly 30 tiles together in one grid, with German lang attributes", () => {
    render(createElement(AlphabetMatrix));
    const grid = screen.getByTestId("alphabet-matrix").querySelector("ul");
    const buttons = within(grid).getAllByRole("button");
    expect(buttons).toHaveLength(30);
    expect(buttons.map((b) => b.textContent.trim())).toEqual([..."ABCDEFGHIJKLMNOPQRSTUVWXYZ", "Ä", "Ö", "Ü", "ß"]);
    expect(grid.querySelectorAll('[lang="de"]')).toHaveLength(30);
  });

  it("plays the German letter name with the German voice, highlights only during playback", async () => {
    const user = userEvent.setup();
    render(createElement(AlphabetMatrix));
    await ready();
    await user.click(tile("C"));
    const u = synth.spoken.at(-1);
    expect(u.text).toBe("Ze");
    expect(u.lang).toBe("de-DE");
    expect(u.voice.name).toBe("Anna");
    expect(tile("C")).toHaveAttribute("data-active", "true");
    await act(async () => synth.finish());
    expect(tile("C")).not.toHaveAttribute("data-active");
  });

  it("interrupts the previous letter, so audio never overlaps", async () => {
    const user = userEvent.setup();
    render(createElement(AlphabetMatrix));
    await ready();
    await user.click(tile("J"));
    await user.click(tile("ß"));
    await user.click(tile("ß"));
    expect(synth.spoken.map((u) => u.text)).toEqual(["Jott", "Eszett", "Eszett"]);
    expect(tile("J")).not.toHaveAttribute("data-active");
    expect(tile("ß")).toHaveAttribute("data-active", "true");
    expect(document.querySelectorAll('[data-active="true"]')).toHaveLength(1);
  });

  it("supports keyboard activation with Enter and Space", async () => {
    const user = userEvent.setup();
    render(createElement(AlphabetMatrix));
    await ready();
    tile("W").focus();
    await user.keyboard("{Enter}");
    expect(synth.spoken.at(-1).text).toBe("We");
    tile("V").focus();
    await user.keyboard(" ");
    expect(synth.spoken.at(-1).text).toBe("Fau");
  });

  it("clears the highlight and reports an error when playback fails", async () => {
    const user = userEvent.setup();
    render(createElement(AlphabetMatrix));
    await ready();
    await user.click(tile("Q"));
    await act(async () => synth.fail());
    expect(tile("Q")).not.toHaveAttribute("data-active");
    expect(screen.getByRole("alert")).toHaveTextContent("could not play");
  });

  it("Play all walks the letters in order and Stop cancels it", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(createElement(AlphabetMatrix));
    await ready();
    await user.click(screen.getByRole("button", { name: /Play all letters/ }));
    expect(synth.spoken.at(-1).text).toBe("A");
    expect(tile("A")).toHaveAttribute("data-active", "true");
    await act(async () => {
      synth.finish();
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(synth.spoken.at(-1).text).toBe("Be");
    expect(tile("B")).toHaveAttribute("data-active", "true");
    await user.click(screen.getByRole("button", { name: "Stop" }));
    expect(document.querySelectorAll('[data-active="true"]')).toHaveLength(0);
    await act(async () => vi.advanceTimersByTimeAsync(2000));
    expect(synth.spoken).toHaveLength(2);
    vi.useRealTimers();
  });

  it("slow speed lowers the speech rate", async () => {
    const user = userEvent.setup();
    render(createElement(AlphabetMatrix));
    await ready();
    await user.click(screen.getByRole("button", { name: "Slow" }));
    expect(screen.getByRole("button", { name: "Slow" })).toHaveAttribute("aria-pressed", "true");
    await user.click(tile("H"));
    expect(synth.spoken.at(-1).rate).toBeLessThan(0.7);
  });

  it("cancels playback when unmounted (navigating away)", async () => {
    const user = userEvent.setup();
    const { unmount } = render(createElement(AlphabetMatrix));
    await ready();
    await ready();
    await user.click(tile("Z"));
    const cancel = vi.spyOn(synth, "cancel");
    unmount();
    expect(cancel).toHaveBeenCalled();
  });

  it("does not play in another language when no German voice exists", async () => {
    synth = installSynth({ voices: [{ lang: "en-US", name: "Samantha" }] });
    render(createElement(AlphabetMatrix));
    expect(await screen.findByTestId("speech-status")).toHaveTextContent("No German voice");
    expect(tile("A")).toBeDisabled();
    expect(synth.spoken).toHaveLength(0);
  });
});
