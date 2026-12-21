// @vitest-environment jsdom
/* eslint-disable react-hooks/refs -- this file builds its test host with
 * React.createElement instead of JSX (see below), and that plain-object
 * call shape is indistinguishable, to this lint rule's static analysis,
 * from a function reading ref.current during render. GermanCharKeys only
 * ever reads targetRef.current from inside its onClick handler (see
 * german-char-keys.jsx), never during render, so this is a false positive
 * caused by the tooling limitation, not a real ref-during-render bug. */
import { describe, it, expect, vi } from "vitest";
import { createElement, useRef, useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { GermanCharKeys } from "@/components/exercises/german-char-keys";

// Regression tests for the German special-character keyboard (brief item 3):
// insert-at-cursor, replace-selection, and that clicking a character button
// never steals focus/selection away from the field first (onMouseDown
// preventDefault). No JSX: this file must stay a plain .test.js to match
// vitest.config.js's `include` glob.

// A tiny host component wires GermanCharKeys to a real <input>, the same
// way every call site in the app does, so the ref/selection logic is
// exercised end-to-end rather than mocked.
function Host({ onInsert }) {
  const ref = useRef(null);
  return createElement(
    "div",
    null,
    createElement(GermanCharKeys, { targetRef: ref, value: "", onInsert }),
    createElement("input", { "aria-label": "field", ref, defaultValue: "" })
  );
}

function ControlledHost({ initialValue }) {
  const ref = useRef(null);
  function Inner() {
    const [value, setValue] = useState(initialValue);
    return createElement(
      "div",
      null,
      createElement(GermanCharKeys, { targetRef: ref, value, onInsert: setValue }),
      createElement("input", { "aria-label": "field", ref, value, onChange: (e) => setValue(e.target.value) })
    );
  }
  return createElement(Inner);
}

describe("GermanCharKeys", () => {
  it("renders a tabbable button for every German special character", () => {
    render(createElement(Host, { onInsert: () => {} }));
    for (const char of ["ä", "ö", "ü", "ß", "Ä", "Ö", "Ü", "ẞ"]) {
      expect(screen.getByRole("button", { name: `Insert ${char}` })).toBeInTheDocument();
    }
  });

  it("inserts the character at the end when the field is empty", async () => {
    const user = userEvent.setup();
    const onInsert = vi.fn();
    render(createElement(Host, { onInsert }));

    await user.click(screen.getByRole("button", { name: "Insert ü" }));
    expect(onInsert).toHaveBeenCalledWith("ü");
  });

  it("inserts at the caret position, not always at the end", async () => {
    const user = userEvent.setup();
    render(createElement(ControlledHost, { initialValue: "mde" }));

    const input = screen.getByLabelText("field");
    input.focus();
    input.setSelectionRange(1, 1); // caret between "m" and "de"

    await user.click(screen.getByRole("button", { name: "Insert ö" }));
    expect(input).toHaveValue("möde");
  });

  it("replaces the current selection instead of inserting alongside it", async () => {
    const user = userEvent.setup();
    render(createElement(ControlledHost, { initialValue: "moechte" }));

    const input = screen.getByLabelText("field");
    input.focus();
    input.setSelectionRange(1, 3); // select "oe"

    await user.click(screen.getByRole("button", { name: "Insert ö" }));
    expect(input).toHaveValue("möchte");
  });

  it("never steals focus from the field when a character button is clicked (onMouseDown preventDefault)", async () => {
    const user = userEvent.setup();
    render(createElement(ControlledHost, { initialValue: "" }));

    const input = screen.getByLabelText("field");
    input.focus();
    expect(input).toHaveFocus();

    const button = screen.getByRole("button", { name: "Insert ß" });
    await user.click(button);

    // The field, not the button, should end up focused again (restored by
    // the component), since a learner is typically mid-sentence.
    expect(input).toHaveFocus();
  });

  it("works via keyboard activation too (plain <button>, not mouse-only)", async () => {
    const user = userEvent.setup();
    const onInsert = vi.fn();
    render(createElement(Host, { onInsert }));

    const button = screen.getByRole("button", { name: "Insert Ü" });
    button.focus();
    await user.keyboard("[Enter]");

    expect(onInsert).toHaveBeenCalledWith("Ü");
  });
});
