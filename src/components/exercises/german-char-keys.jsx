"use client";

const CHARS = ["ä", "ö", "ü", "ß", "Ä", "Ö", "Ü", "ẞ"];

/**
 * Reusable row of buttons for the German special characters that are hard
 * to type on a non-German keyboard. Inserts at the cursor, or replaces the
 * current selection, in the input/textarea `targetRef` points at; works
 * the same way with mouse, touch or keyboard (the buttons are plain,
 * tabbable <button> elements -- no custom key handling to maintain).
 *
 * `onInsert(nextValue)` is called with the field's full next value; the
 * caller is expected to feed that straight into its own controlled-input
 * state. `onMouseDown` calls `preventDefault()` so clicking a character
 * button never steals focus/selection away from the field first.
 */
export function GermanCharKeys({ targetRef, value, onInsert }) {
  function insert(char) {
    const el = targetRef?.current;
    const current = value ?? "";
    if (!el || typeof el.selectionStart !== "number") {
      onInsert(current + char);
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd ?? start;
    const next = current.slice(0, start) + char + current.slice(end);
    onInsert(next);
    const caret = start + char.length;
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(caret, caret);
    });
  }

  return (
    <div role="group" aria-label="Insert German special character" className="flex flex-wrap gap-1 mb-2">
      {CHARS.map((char) => (
        <button
          key={char}
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => insert(char)}
          aria-label={`Insert ${char}`}
          className="rounded-md border px-2 py-1 text-sm font-medium leading-none hover:bg-accent active:bg-accent"
        >
          {char}
        </button>
      ))}
    </div>
  );
}
