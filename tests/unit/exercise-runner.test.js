// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { createElement } from "react";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ExerciseRunner } from "@/components/exercises/exercise-runner";

// Regression tests for the hosted-beta usability audit: a multiple_choice
// RadioGroup was controlled with a Number() value while each item's own
// value is a string, so Radix's internal `===` check never matched and a
// clicked option never visibly showed as selected (though the click
// handler itself still fired). These pin down that (a) the selected
// option is now visibly marked via data-checked/aria-checked, (b) mouse
// and keyboard both reach the same state, and (c) the exercise still
// submits the right (numeric) index.
//
// No JSX here: this file must stay a plain .test.js to match
// vitest.config.js's `include` glob, so components are built with
// React.createElement instead.

const multipleChoiceExercise = {
  id: "ex-1",
  type: "multiple_choice",
  skill: "grammar",
  points: 10,
  prompt: "Wie sagt man Hello?",
  content: { options: ["Hallo", "Tschüss", "Danke"] },
  correct_answer: { index: 0 },
};

function renderRunner(exercise, props) {
  return render(createElement(ExerciseRunner, { exercise, ...props }));
}

describe("ExerciseRunner multiple_choice", () => {
  it("waits for persistence before feedback and prevents duplicate submissions", async () => {
    const user = userEvent.setup();
    let finishSave;
    const onComplete = vi.fn(() => new Promise((resolve) => { finishSave = resolve; }));
    renderRunner(multipleChoiceExercise, { onComplete });
    await user.click(screen.getAllByRole("radio")[0]);
    const submit = screen.getByRole("button", { name: "Submit" });
    await user.click(submit);
    expect(screen.getByRole("status")).toHaveTextContent("Saving your response");
    expect(screen.queryByText("Correct!")).not.toBeInTheDocument();
    expect(submit).toBeDisabled();
    await user.click(submit);
    expect(onComplete).toHaveBeenCalledTimes(1);
    await act(async () => { finishSave(); });
    expect(screen.getByText("Correct!")).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("reports a failed save without success feedback and allows retry", async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(undefined);
    renderRunner(multipleChoiceExercise, { onComplete });
    await user.click(screen.getAllByRole("radio")[0]);
    await user.click(screen.getByRole("button", { name: "Submit" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Could not finish saving");
    expect(screen.queryByText("Correct!")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Submit" }));
    expect(screen.getByText("Correct!")).toBeInTheDocument();
    expect(onComplete).toHaveBeenCalledTimes(2);
  });

  it("visibly marks the clicked option as selected (data-checked/aria-checked), not just handling the click", async () => {
    const user = userEvent.setup();
    renderRunner(multipleChoiceExercise, { onComplete: () => {} });

    const options = screen.getAllByRole("radio");
    expect(options[0]).toHaveAttribute("aria-checked", "false");

    await user.click(options[0]);

    expect(options[0]).toHaveAttribute("aria-checked", "true");
    expect(options[1]).toHaveAttribute("aria-checked", "false");
  });

  it("supports keyboard selection (focus + Space), the same as a click", async () => {
    const user = userEvent.setup();
    renderRunner(multipleChoiceExercise, { onComplete: () => {} });

    const options = screen.getAllByRole("radio");
    options[1].focus();
    expect(options[1]).toHaveAttribute("aria-checked", "false");

    await user.keyboard("[Space]");
    expect(options[1]).toHaveAttribute("aria-checked", "true");
    expect(options[0]).toHaveAttribute("aria-checked", "false");
  });

  it("submits the selected option as a numeric index matching correct_answer.index", async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn();
    renderRunner(multipleChoiceExercise, { onComplete });

    const options = screen.getAllByRole("radio");
    await user.click(options[0]);
    await user.click(screen.getByRole("button", { name: "Submit" }));

    expect(onComplete).toHaveBeenCalledTimes(1);
    const result = onComplete.mock.calls[0][0];
    expect(result.response).toEqual({ index: 0 });
    expect(result.isCorrect).toBe(true);
    expect(result.assessmentMethod).toBe("auto");
  });

  it("shows the correct answer text (never blank) when the learner picks the wrong option", async () => {
    const user = userEvent.setup();
    renderRunner(multipleChoiceExercise, { onComplete: () => {} });

    const options = screen.getAllByRole("radio");
    await user.click(options[1]); // "Tschüss" -- wrong
    await user.click(screen.getByRole("button", { name: "Submit" }));

    expect(screen.getByText(/Correct answer:/)).toHaveTextContent("Correct answer: Hallo");
  });

  // Phase 3 pause/resume (src/app/(app)/learn/page.js): a previously
  // recorded response is re-graded on mount so a resumed lesson shows the
  // learner's real prior answer instead of silently re-presenting a blank
  // form for an exercise they already did.
  it("renders already in the submitted/feedback state when given previousResponse, without calling onComplete", () => {
    const onComplete = vi.fn();
    renderRunner(multipleChoiceExercise, { onComplete, previousResponse: { index: 0 } });

    expect(screen.getByText("Correct!")).toBeInTheDocument();
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
    expect(onComplete).not.toHaveBeenCalled();
  });

  it("re-grades a previously-recorded wrong response faithfully, not as a blank/fresh attempt", () => {
    renderRunner(multipleChoiceExercise, { onComplete: () => {}, previousResponse: { index: 1 } });

    expect(screen.getByText("Not quite.")).toBeInTheDocument();
    expect(screen.getByText(/Correct answer:/)).toHaveTextContent("Correct answer: Hallo");
  });
});

describe("ExerciseRunner reading_comprehension", () => {
  const exercise = {
    id: "ex-2",
    type: "reading_comprehension",
    skill: "reading",
    points: 10,
    prompt: "Lies und beantworte.",
    content: {
      passage: "Anna heißt Anna.",
      questions: [
        { q: "Wie heißt sie?", options: ["Anna", "Ben"], answerIndex: 0 },
        { q: "Ist sie müde?", options: ["Ja", "Nein"], answerIndex: 1 },
      ],
    },
  };

  it("tracks each question's radio group independently and shows a per-question breakdown on submit", async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn();
    renderRunner(exercise, { onComplete });

    const groups = screen.getAllByRole("radiogroup");
    expect(groups).toHaveLength(2);

    // Answer question 1 correctly, question 2 incorrectly.
    await user.click(screen.getAllByRole("radio")[0]); // q1: "Anna" (correct)
    await user.click(screen.getAllByRole("radio")[2]); // q2: "Ja" (wrong, answerIndex is 1)
    await user.click(screen.getByRole("button", { name: "Submit" }));

    expect(onComplete).toHaveBeenCalledTimes(1);
    const result = onComplete.mock.calls[0][0];
    expect(result.response).toEqual({ answers: [0, 0] });
    expect(result.correctCount).toBe(1);

    expect(screen.getByText(/You got 1\/2 right/)).toBeInTheDocument();
    expect(screen.getByText(/Nein/)).toBeInTheDocument(); // correct answer shown for the missed question
  });
});

describe("ExerciseRunner speaking_prompt (partner roleplay)", () => {
  const roleplayExercise = {
    id: "ex-3",
    type: "speaking_prompt",
    skill: "speaking",
    points: 10,
    prompt: "Üben Sie den Dialog.",
    content: {
      instructions: "Practice the dialogue below.",
      modelDialogue: "Kellner: Was möchten Sie?\nGast: Ich möchte einen Kaffee, bitte.",
      modelDialogueEn: "Waiter: What would you like?\nGuest: I would like a coffee, please.",
      rubric: ["Used both role names", "Pronounced ö correctly"],
    },
  };

  const soloExercise = {
    id: "ex-4",
    type: "speaking_prompt",
    skill: "speaking",
    points: 10,
    prompt: "Stellen Sie sich vor.",
    content: {
      instructions: "Introduce yourself.",
      modelDialogue: "Ich heiße Anna. Ich komme aus Berlin.",
    },
  };

  it("parses distinct speaker labels from modelDialogue and shows a partner option only when there is more than one role", async () => {
    renderRunner(roleplayExercise, { onComplete: () => {} });

    const rolesLine = screen.getByText(/Roles:/);
    expect(rolesLine).toHaveTextContent("Kellner");
    expect(rolesLine).toHaveTextContent("Gast");
    expect(screen.getByRole("button", { name: "I practiced this with a partner" })).toBeInTheDocument();
  });

  it("does not offer a partner mode for a single-speaker (solo) dialogue", async () => {
    renderRunner(soloExercise, { onComplete: () => {} });

    expect(screen.queryByText(/Roles:/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "I practiced this with a partner" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "I rehearsed this alone" })).toBeInTheDocument();
  });

  it("shows the English translation only after the toggle is clicked, and can hide it again", async () => {
    const user = userEvent.setup();
    renderRunner(roleplayExercise, { onComplete: () => {} });

    expect(screen.queryByText(/What would you like/)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Show English translation" }));
    expect(screen.getByText(/What would you like/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Hide English translation" }));
    expect(screen.queryByText(/What would you like/)).not.toBeInTheDocument();
  });

  it("tags a partner-practiced submission as assessmentMethod 'partner' and a solo one as 'self'", async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn();
    renderRunner(roleplayExercise, { onComplete });

    await user.click(screen.getByRole("button", { name: "I practiced this with a partner" }));
    await user.click(screen.getByRole("button", { name: "I practiced it aloud" }));
    await user.click(screen.getByRole("checkbox", { name: /Used both role names/ }));
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(onComplete).toHaveBeenCalledTimes(1);
    const result = onComplete.mock.calls[0][0];
    expect(result.assessmentMethod).toBe("partner");
    expect(result.response.method).toBe("partner");
    expect(result.score).toBe(5); // 1 of 2 criteria met, out of 10 points
  });

  it("tags a solo rehearsal as assessmentMethod 'self', never as a validated automated grade", async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn();
    renderRunner(soloExercise, { onComplete });

    await user.click(screen.getByRole("button", { name: "I rehearsed this alone" }));
    await user.click(screen.getByRole("button", { name: "I practiced it aloud" }));
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(onComplete).toHaveBeenCalledTimes(1);
    const result = onComplete.mock.calls[0][0];
    expect(result.assessmentMethod).toBe("self");
    expect(result.isCorrect).toBeNull();
  });
});


// Phase 3 'diagnostic-vs-graded labeling': every exercise now shows a
// badge telling the learner, before they answer, whether it counts
// toward their lesson score. Keyed on exercise.type (what
// complete_lesson() actually checks), not exercise.stage.
describe('ExerciseRunner grading badge', () => {
  it('labels an auto-graded exercise type as Graded', () => {
    renderRunner(multipleChoiceExercise, { onComplete: () => {} });
    expect(screen.getByText('Graded')).toBeInTheDocument();
  });

  it('labels an explanation (teach-stage) exercise as Teaching, not Graded', () => {
    renderRunner(
      { id: 'ex-exp', type: 'explanation', skill: 'grammar', content: { body: 'Some grammar point.' } },
      { onComplete: () => {} }
    );
    expect(screen.getByText('Teaching')).toBeInTheDocument();
    expect(screen.queryByText('Graded')).not.toBeInTheDocument();
  });

  it('labels a flashcard_set exercise as Review, not Graded', () => {
    renderRunner(
      { id: 'ex-fc', type: 'flashcard_set', skill: 'vocabulary', content: { vocabulary_ids: ['v1', 'v2'] } },
      { onComplete: () => {} }
    );
    expect(screen.getByText('Review')).toBeInTheDocument();
    expect(screen.queryByText('Graded')).not.toBeInTheDocument();
  });
});

// Phase 6, then revised for 00039_information_gap_data_boundary.sql: a
// genuine two-role information-gap task used to put both partners' secret
// cards in the same instructions text, trusting the two people reading it
// on their own screens to "cover" the half that wasn't theirs -- that was
// fixed (Phase 6) by only ever rendering one role's card, but the data for
// both roles still travelled over the wire to every client regardless of
// which role (if any) they'd picked, so DevTools or a raw network capture
// still saw everything. The real fix moved the split server-side:
// get_lesson_exercise_content now never sends a partner card the caller
// hasn't earned by calling choose_information_gap_role first, so
// `exercise.content` reaching this component before a role is chosen has
// neither partnerA nor partnerB at all. These tests reflect that: the
// fixture starts with both cards absent, and onChooseRole (mocked as
// chooseInformationGapRole would behave) is what hands back the
// newly-filtered content for the chosen role.
describe("ExerciseRunner information-gap task", () => {
  const partnerA = {
    label: "Partner A's schedule",
    schedule: { Montag: "Fußball spielen", Mittwoch: "? (frag Partner B)" },
    extra: "Du magst Fußball nicht so gern.",
  };
  const partnerB = {
    label: "Partner B's schedule",
    schedule: { Montag: "? (frag Partner A)", Mittwoch: "kochen" },
    extra: "Dein Lieblingshobby ist Schwimmen.",
  };
  const sharedGoal = "Find one day you could do the same activity together.";
  const modelDialogue = "A: Was machst du am Mittwoch?\nB: Am Mittwoch koche ich.";
  const rubric = ["Asks at least two genuine questions"];

  // What get_lesson_exercise_content returns before any role is on file:
  // both partner cards and the model dialogue are stripped server-side.
  const infoGapExercise = {
    id: "ex-infogap",
    type: "speaking_prompt",
    skill: "speaking",
    points: 15,
    prompt: "Partneraufgabe: der Wochenplan.",
    content: {
      instructions: "Ask each other about your missing days.",
      taskType: "information_gap",
      sharedGoal,
      rubric,
    },
  };

  // Mirrors filter_information_gap_content's actual behavior for each role.
  function mockChooseRole(role) {
    if (role === "A") return Promise.resolve({ ...infoGapExercise.content, partnerA });
    if (role === "B") return Promise.resolve({ ...infoGapExercise.content, partnerB });
    return Promise.resolve({ ...infoGapExercise.content, partnerA, partnerB, modelDialogue });
  }

  it("shows a role choice first, with neither partner's card rendered yet", () => {
    renderRunner(infoGapExercise, { onComplete: () => {}, onChooseRole: mockChooseRole });
    expect(screen.getByRole("button", { name: "I'm Partner A" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "I'm Partner B" })).toBeInTheDocument();
    expect(screen.queryByText("Partner A's schedule")).not.toBeInTheDocument();
    expect(screen.queryByText("Partner B's schedule")).not.toBeInTheDocument();
  });

  it("choosing Partner A calls onChooseRole and renders only the content it returns -- Partner B's card never reaches the DOM", async () => {
    const user = userEvent.setup();
    const onChooseRole = vi.fn(mockChooseRole);
    renderRunner(infoGapExercise, { onComplete: () => {}, onChooseRole });

    await user.click(screen.getByRole("button", { name: "I'm Partner A" }));

    expect(onChooseRole).toHaveBeenCalledWith("A");
    expect(await screen.findByText("Partner A's schedule")).toBeInTheDocument();
    expect(screen.getByText("Fußball spielen")).toBeInTheDocument();
    expect(screen.queryByText("Partner B's schedule")).not.toBeInTheDocument();
    expect(screen.queryByText("kochen")).not.toBeInTheDocument();
    // The model dialogue spells out both sides' filled-in answers, so it
    // must not appear in partner mode -- only in the "practicing alone" path.
    expect(screen.queryByText(/Am Mittwoch koche ich/)).not.toBeInTheDocument();
  });

  it("choosing Partner B renders only the content onChooseRole returns, and Save submits the role and a partner assessment", async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn();
    renderRunner(infoGapExercise, { onComplete, onChooseRole: mockChooseRole });

    await user.click(screen.getByRole("button", { name: "I'm Partner B" }));
    expect(await screen.findByText("Partner B's schedule")).toBeInTheDocument();
    expect(screen.queryByText("Partner A's schedule")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "We agreed on a shared activity" }));
    expect(screen.getByText(/Find one day you could do the same activity together/)).toBeInTheDocument();

    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(onComplete).toHaveBeenCalledTimes(1);
    const result = onComplete.mock.calls[0][0];
    expect(result.response.role).toBe("B");
    expect(result.assessmentMethod).toBe("partner");
  });

  it("practicing alone fetches both cards via onChooseRole and walks through them in sequence before reaching the shared goal", async () => {
    const user = userEvent.setup();
    renderRunner(infoGapExercise, { onComplete: () => {}, onChooseRole: mockChooseRole });

    await user.click(screen.getByRole("button", { name: "Practicing alone (I'll do both roles)" }));
    expect(await screen.findByText("Partner A's schedule")).toBeInTheDocument();
    expect(screen.queryByText("Partner B's schedule")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "I said Partner A's side aloud" }));
    expect(screen.getByText("Partner B's schedule")).toBeInTheDocument();
    expect(screen.queryByText("Partner A's schedule")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "I said Partner B's side aloud" }));
    // Both cards have now genuinely been seen, so the model dialogue is safe to show.
    expect(screen.getByText(/Am Mittwoch koche ich/)).toBeInTheDocument();
  });

  it("surfaces an error and keeps the role picker visible if onChooseRole rejects", async () => {
    const user = userEvent.setup();
    const onChooseRole = vi.fn(() => Promise.reject(new Error("network down")));
    renderRunner(infoGapExercise, { onComplete: () => {}, onChooseRole });

    await user.click(screen.getByRole("button", { name: "I'm Partner A" }));

    expect(await screen.findByText("network down")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "I'm Partner A" })).toBeInTheDocument();
    expect(screen.queryByText("Partner A's schedule")).not.toBeInTheDocument();
  });
});
