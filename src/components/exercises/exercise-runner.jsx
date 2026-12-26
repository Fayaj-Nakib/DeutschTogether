"use client";

import { useMemo, useRef, useState } from "react";
import { gradeExercise, correctAnswerText } from "@/lib/grading";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { SpeakButton } from "@/components/exercises/speak-button";
import { GermanCharKeys } from "@/components/exercises/german-char-keys";
import { TeachingBlock, DialogueViewer, parseDialogue } from "@/components/teaching/teaching-blocks";
import { CheckCircle2, XCircle } from "lucide-react";

function shuffled(array) {
  const copy = [...array];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Renders one exercise and calls onComplete({ response, isCorrect, score,
 * maxScore, assessmentMethod, ... }) once the learner submits. Parent page
 * is responsible for persisting the attempt (exercise_attempts) and any
 * mistake_logs row.
 *
 * `showEnglish` (from profile.preferred_explanation_language !== "de")
 * switches on the exercise's English instructional framing
 * (`exercise.prompt_en`) above the German prompt -- never a translation of
 * the target-language answer content itself. See docs/CURRICULUM.md.
 *
 * `previousResponse`, when set, renders this exercise already in its
 * submitted/feedback state on mount instead of a blank form -- how a
 * resumed lesson (src/app/(app)/learn/page.js) shows exercises the
 * learner already answered in an earlier visit, reconstructed by
 * re-grading their stored response rather than storing anything new.
 *
 * `onChooseRole(role)`, only used by information-gap speaking_prompt
 * exercises, must call chooseInformationGapRole (src/lib/queries/
 * curriculum.js) and return its filtered content -- the one real write
 * path for 00039_information_gap_data_boundary.sql's server-side role
 * record. There is no other way for the learner's choice to be
 * persisted and filtered.
 */
export function ExerciseRunner({
  exercise,
  onComplete,
  showEnglish = false,
  previousResponse = null,
  onChooseRole,
}) {
  // Phase 3 resume support: grading is a pure function of (exercise,
  // response), so a previously-recorded response can be re-graded here to
  // reconstruct the exact feedback the learner already saw, without
  // storing anything new or calling onComplete again (which would
  // re-persist an attempt that's already in exercise_attempts).
  const [submitted, setSubmitted] = useState(() => previousResponse != null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const savingRef = useRef(false);
  const [result, setResult] = useState(() =>
    previousResponse != null ? { response: previousResponse, ...gradeExercise(exercise, previousResponse) } : null
  );

  async function handleSubmit(response) {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setSaveError(null);
    const graded = gradeExercise(exercise, response);
    try {
      await onComplete({ response, ...graded });
      setResult({ response, ...graded });
      setSubmitted(true);
    } catch {
      setSaveError("Could not finish saving. Please try submitting again.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  let content;
  if (submitted && result) {
    content = <ExerciseFeedback exercise={exercise} result={result} showEnglish={showEnglish} />;
  } else {
    const props = { exercise, onSubmit: handleSubmit, showEnglish };
    switch (exercise.type) {
      case "multiple_choice":
        content = <MultipleChoice {...props} />;
        break;
      case "fill_blank":
        content = <FillBlank {...props} />;
        break;
      case "sentence_order":
        content = <SentenceOrder {...props} />;
        break;
      case "reading_comprehension":
        content = <Comprehension {...props} mode="reading" />;
        break;
      case "listening_comprehension":
        content = <Comprehension {...props} mode="listening" />;
        break;
      case "writing_prompt":
        content = <WritingPrompt {...props} />;
        break;
      case "speaking_prompt":
        content =
          exercise.content?.taskType === "information_gap" ? (
            <InformationGapTask {...props} onChooseRole={onChooseRole} />
          ) : (
            <SpeakingPrompt {...props} />
          );
        break;
      case "flashcard_set":
        content = <FlashcardPreview {...props} />;
        break;
      case "explanation":
        content = <ExplanationCard {...props} />;
        break;
      default:
        content = <p className="text-muted-foreground">Unsupported exercise type.</p>;
    }
  }

  return (
    <div>
      <GradingBadge exercise={exercise} />
      {saving && <p role="status">Saving your response and review cards…</p>}
      {saveError && <p role="alert">{saveError}</p>}
      <fieldset disabled={saving} className="min-w-0">{content}</fieldset>
    </div>
  );
}

const GRADING_LABEL = {
  explanation: { text: "Teaching", variant: "outline" },
  flashcard_set: { text: "Review", variant: "outline" },
  writing_prompt: { text: "Self-assessed", variant: "secondary" },
  speaking_prompt: { text: "Self-assessed", variant: "secondary" },
};

/**
 * Phase 3 "diagnostic-vs-graded labeling": tells the learner, before they
 * even answer, whether this specific activity counts toward their lesson
 * score. Keyed on exercise.type, which is what complete_lesson() actually
 * checks (00030_lesson_mastery_system.sql) -- not exercise.stage, which
 * describes pedagogical sequencing (teach/demonstrate/guided_practice/
 * independent_practice/assessment) but does not by itself determine
 * gradedness: a guided_practice multiple_choice exercise is graded
 * exactly like an independent_practice one, so labeling by stage would be
 * misleading. Every type not listed above (multiple_choice, fill_blank,
 * sentence_order, reading/listening_comprehension) genuinely is graded,
 * so it gets an explicit "Graded" label rather than silence.
 */
function GradingBadge({ exercise }) {
  const { text, variant } = GRADING_LABEL[exercise.type] ?? { text: "Graded", variant: "default" };
  return (
    <Badge variant={variant} className="mb-2 text-[10px] font-normal">
      {text}
    </Badge>
  );
}

function ExerciseFeedback({ exercise, result, showEnglish }) {
  if (exercise.type === "explanation") {
    return (
      <div>
        <ExplanationContent exercise={exercise} showEnglish={showEnglish} />
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground" role="status">
          <CheckCircle2 className="size-4" /> Reviewed. This stays here for you to come back to.
        </p>
      </div>
    );
  }

  if (exercise.type === "reading_comprehension" || exercise.type === "listening_comprehension") {
    const questions = exercise.content?.questions ?? [];
    return (
      <Alert variant={result.isCorrect ? "default" : "destructive"}>
        {result.isCorrect ? <CheckCircle2 className="size-4" /> : <XCircle className="size-4" />}
        <AlertDescription>
          <p>
            You got {result.correctCount}/{result.totalQuestions} right.
          </p>
          <ul className="mt-2 space-y-1.5">
            {questions.map((q, i) => {
              const per = result.perQuestion?.[i];
              return (
                <li key={i} className="flex items-start gap-2 text-sm">
                  {per?.isCorrect ? (
                    <CheckCircle2 className="size-3.5 mt-0.5 shrink-0 text-primary" />
                  ) : (
                    <XCircle className="size-3.5 mt-0.5 shrink-0 text-destructive" />
                  )}
                  <span>
                    {q.q}
                    {!per?.isCorrect && (
                      <> &mdash; correct answer: <strong>{q.options?.[per?.correctIndex]}</strong></>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
          {exercise.explanation && <p className="mt-2 text-sm">{exercise.explanation}</p>}
        </AlertDescription>
      </Alert>
    );
  }

  if (!result.gradable) {
    return (
      <Alert>
        <CheckCircle2 className="size-4" />
        <AlertDescription>
          {result.score === null
            ? "Saved. Compare your answer with the reference below."
            : `Self-assessed: ${result.score}/${result.maxScore} (not an automated grade).`}
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <Alert variant={result.isCorrect ? "default" : "destructive"}>
      {result.isCorrect ? <CheckCircle2 className="size-4" /> : <XCircle className="size-4" />}
      <AlertDescription>
        {result.isCorrect ? "Correct!" : "Not quite."}
        {exercise.explanation && <p className="mt-1 text-sm">{exercise.explanation}</p>}
        {!result.isCorrect && (
          <p className="mt-1 text-sm font-medium">Correct answer: {correctAnswerText(exercise)}</p>
        )}
      </AlertDescription>
    </Alert>
  );
}

function Prompt({ exercise, showEnglish }) {
  const showTranslation = showEnglish && exercise.prompt_en;
  return (
    <div className="mb-3">
      <p className="font-medium">{showTranslation ? exercise.prompt_en : exercise.prompt}</p>
      {showTranslation && <p className="text-xs text-muted-foreground mt-0.5">{exercise.prompt}</p>}
    </div>
  );
}

function MultipleChoice({ exercise, onSubmit, showEnglish }) {
  // Radix's RadioGroup compares its `value` against each item's `value`
  // as plain strings -- keeping `choice` as a string (not Number(v)) all
  // the way through state is what makes the selected option actually show
  // as selected. Only convert to a number at submit time, to match
  // exercise.correct_answer.index.
  const [choice, setChoice] = useState(null);
  const options = exercise.content?.options ?? [];
  return (
    <div>
      <Prompt exercise={exercise} showEnglish={showEnglish} />
      <RadioGroup value={choice ?? ""} onValueChange={setChoice} className="space-y-2">
        {options.map((opt, i) => (
          <label key={i} className="flex items-center gap-2 rounded-md border px-3 py-2 cursor-pointer hover:bg-accent has-[[data-checked]]:border-primary has-[[data-checked]]:bg-accent">
            <RadioGroupItem value={String(i)} />
            {opt}
          </label>
        ))}
      </RadioGroup>
      <Button className="mt-4" disabled={choice === null} onClick={() => onSubmit({ index: Number(choice) })}>
        Submit
      </Button>
    </div>
  );
}

function FillBlank({ exercise, onSubmit, showEnglish }) {
  const [text, setText] = useState("");
  const inputRef = useRef(null);
  return (
    <div>
      <Prompt exercise={exercise} showEnglish={showEnglish} />
      <p className="mb-2 font-mono text-sm">{exercise.content?.sentence}</p>
      <GermanCharKeys targetRef={inputRef} value={text} onInsert={setText} />
      <Input ref={inputRef} value={text} onChange={(e) => setText(e.target.value)} placeholder="Type the missing word" />
      <Button className="mt-4" disabled={!text.trim()} onClick={() => onSubmit({ text })}>
        Submit
      </Button>
    </div>
  );
}

function SentenceOrder({ exercise, onSubmit, showEnglish }) {
  const words = exercise.content?.words ?? [];
  const [pool, setPool] = useState(() => shuffled(words));
  const [chosen, setChosen] = useState([]);

  function pick(word, idx) {
    setChosen((c) => [...c, word]);
    setPool((p) => p.filter((_, i) => i !== idx));
  }
  function reset() {
    setChosen([]);
    setPool(shuffled(words));
  }

  return (
    <div>
      <Prompt exercise={exercise} showEnglish={showEnglish} />
      <div className="min-h-10 flex flex-wrap gap-2 rounded-md border bg-muted/30 p-2 mb-3">
        {chosen.map((w, i) => (
          <Badge key={i} variant="secondary">{w}</Badge>
        ))}
      </div>
      <div className="flex flex-wrap gap-2 mb-4">
        {pool.map((w, i) => (
          <Button key={i} type="button" variant="outline" size="sm" onClick={() => pick(w, i)}>
            {w}
          </Button>
        ))}
      </div>
      <div className="flex gap-2">
        <Button variant="ghost" onClick={reset}>Reset</Button>
        <Button disabled={chosen.length !== words.length} onClick={() => onSubmit({ sentence: chosen.join(" ") })}>
          Submit
        </Button>
      </div>
    </div>
  );
}

function Comprehension({ exercise, onSubmit, mode, showEnglish }) {
  const questions = exercise.content?.questions ?? [];
  // Same string-vs-number pitfall as MultipleChoice: keep each answer as a
  // string while it's RadioGroup-controlled state, convert on submit.
  const [answers, setAnswers] = useState(Array(questions.length).fill(null));

  function setAnswer(i, value) {
    setAnswers((a) => {
      const next = [...a];
      next[i] = value;
      return next;
    });
  }

  return (
    <div>
      <Prompt exercise={exercise} showEnglish={showEnglish} />
      <div className="rounded-md border bg-muted/30 p-3 mb-4 whitespace-pre-line text-sm">
        {mode === "listening" ? (
          <div className="flex items-start gap-3">
            <SpeakButton text={exercise.content?.transcript} lang={exercise.content?.ttsLang || "de-DE"} />
            <details className="flex-1">
              <summary className="cursor-pointer text-muted-foreground">Show transcript</summary>
              <p className="mt-2">{exercise.content?.transcript}</p>
            </details>
          </div>
        ) : (
          exercise.content?.passage
        )}
      </div>
      <div className="space-y-4">
        {questions.map((q, i) => (
          <div key={i}>
            <p className="text-sm font-medium mb-2">{q.q}</p>
            <RadioGroup value={answers[i] ?? ""} onValueChange={(v) => setAnswer(i, v)} className="space-y-1">
              {q.options.map((opt, j) => (
                <label key={j} className="flex items-center gap-2 text-sm cursor-pointer rounded-md px-1 py-0.5 has-[[data-checked]]:bg-accent">
                  <RadioGroupItem value={String(j)} />
                  {opt}
                </label>
              ))}
            </RadioGroup>
          </div>
        ))}
      </div>
      <Button
        className="mt-4"
        disabled={answers.some((a) => a === null)}
        onClick={() => onSubmit({ answers: answers.map((a) => (a === null ? null : Number(a))) })}
      >
        Submit
      </Button>
    </div>
  );
}

/** Rubric checklist used by both WritingPrompt and SpeakingPrompt in place
 * of an arbitrary 1-5 number: the learner (or, in partner mode, their
 * roleplay partner) checks off which concrete criteria from the exercise
 * were met, and the score is derived from how many were. */
function RubricChecklist({ rubric, criteria, onToggle, label }) {
  return (
    <div className="mb-3">
      <p className="text-sm mb-2">{label}</p>
      <ul className="space-y-2">
        {rubric.map((text, i) => (
          <li key={i}>
            <label className="flex items-start gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={!!criteria[i]?.met}
                onChange={(e) => onToggle(i, e.target.checked)}
              />
              {text}
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}

function useRubricCriteria(rubric) {
  const [criteria, setCriteria] = useState(() => rubric.map((label) => ({ label, met: false })));
  function toggle(i, met) {
    setCriteria((c) => c.map((item, idx) => (idx === i ? { ...item, met } : item)));
  }
  return [criteria, toggle];
}

function WritingPrompt({ exercise, onSubmit, showEnglish }) {
  const [text, setText] = useState("");
  const [revealed, setRevealed] = useState(false);
  const rubric = exercise.content?.rubric ?? [];
  const [criteria, toggle] = useRubricCriteria(rubric);
  const textareaRef = useRef(null);

  if (revealed) {
    return (
      <div>
        <Prompt exercise={exercise} showEnglish={showEnglish} />
        <p className="text-sm whitespace-pre-line rounded-md border bg-muted/30 p-3 mb-3">{text}</p>
        <p className="text-sm font-medium mb-1">Reference answer</p>
        <p className="text-sm whitespace-pre-line rounded-md border p-3 mb-3">{exercise.content?.referenceAnswer}</p>
        {rubric.length > 0 ? (
          <>
            <RubricChecklist
              rubric={rubric}
              criteria={criteria}
              onToggle={toggle}
              label="Self-assessment (your own honest check, not an automated writing grade):"
            />
            <Button onClick={() => onSubmit({ text, assessment: { criteria }, method: "self" })}>Save</Button>
          </>
        ) : (
          <Button onClick={() => onSubmit({ text, method: "self" })}>Save</Button>
        )}
      </div>
    );
  }

  return (
    <div>
      <Prompt exercise={exercise} showEnglish={showEnglish} />
      <p className="text-sm text-muted-foreground mb-2">{exercise.content?.instructions}</p>
      <GermanCharKeys targetRef={textareaRef} value={text} onInsert={setText} />
      <Textarea ref={textareaRef} rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder="Write your answer in German" />
      <Button className="mt-4" disabled={!text.trim()} onClick={() => setRevealed(true)}>
        Compare with reference answer
      </Button>
    </div>
  );
}

/** Splits a modelDialogue string like "Kellner: ...\nGast: ..." into its
 * distinct speaker labels, so the UI can show "Role A / Role B" without
 * needing separately authored role-name content. */
function dialogueRoles(dialogue) {
  if (!dialogue) return [];
  const labels = [];
  for (const line of dialogue.split("\n")) {
    const match = line.match(/^([^:]{1,20}):/);
    if (match && !labels.includes(match[1])) labels.push(match[1]);
  }
  return labels;
}

/**
 * A genuine two-role information-gap task (content.taskType ===
 * "information_gap"): content.partnerA/content.partnerB each hold only
 * half of the picture. The server, not this component, is the actual
 * confidentiality boundary -- get_lesson_exercise_content (00039_
 * information_gap_data_boundary.sql) only ever sends this user's own
 * partner card (plus modelDialogue only once a role of "alone" is on
 * file), so `exercise.content` here already reflects whatever role (if
 * any) this user has previously chosen. The role is derived from its
 * shape rather than tracked separately, since that shape is the one
 * source of truth: partnerA present without partnerB means a role of
 * "A" is already recorded; both present means "alone"; neither present
 * means no role has been chosen yet. Choosing a role for the first time
 * calls onChooseRole, which persists it server-side (sticky -- it can't
 * be switched afterward) and returns the newly-filtered content.
 */
function InformationGapTask({ exercise, onSubmit, showEnglish, onChooseRole }) {
  const [content, setContent] = useState(exercise.content ?? {});
  const [choosing, setChoosing] = useState(false);
  const [chooseError, setChooseError] = useState(null);
  const hasA = content.partnerA != null;
  const hasB = content.partnerB != null;
  const role = hasA && hasB ? "alone" : hasA ? "A" : hasB ? "B" : null; // 'A' | 'B' | 'alone' | null
  const [aloneStep, setAloneStep] = useState(0); // 0: Partner A's card, 1: Partner B's card, 2: shared goal
  const [revealed, setRevealed] = useState(false);
  const rubric = content.rubric ?? [];
  const [criteria, toggle] = useRubricCriteria(rubric);
  const dialogueEn = content.modelDialogueEn;
  const [showTranslation, setShowTranslation] = useState(false);

  async function chooseRole(requestedRole) {
    setChoosing(true);
    setChooseError(null);
    try {
      const filtered = await onChooseRole(requestedRole);
      setContent(filtered ?? {});
    } catch (err) {
      setChooseError(err.message ?? "Could not save your role choice. Please try again.");
    } finally {
      setChoosing(false);
    }
  }

  function renderCard(card) {
    if (!card) return null;
    return (
      <div className="rounded-md border bg-muted/30 p-3 mb-3">
        <p className="text-sm font-medium mb-2">{card.label}</p>
        <ul className="text-sm space-y-1 mb-2">
          {Object.entries(card.schedule ?? {}).map(([day, activity]) => (
            <li key={day}>
              <span className="font-medium">{day}:</span> {activity}
            </li>
          ))}
        </ul>
        {card.extra && <p className="text-xs text-muted-foreground">{card.extra}</p>}
      </div>
    );
  }

  function goalAndSave(method) {
    return (
      <>
        {content.sharedGoal && (
          <p className="text-sm mb-3">
            <span className="font-medium">Shared goal:</span> {content.sharedGoal}
          </p>
        )}
        {rubric.length > 0 ? (
          <>
            <RubricChecklist rubric={rubric} criteria={criteria} onToggle={toggle} label="Self-assessment:" />
            <Button onClick={() => onSubmit({ role, assessment: { criteria }, method })}>Save</Button>
          </>
        ) : (
          <Button onClick={() => onSubmit({ role, method })}>Save</Button>
        )}
      </>
    );
  }

  let body;
  if (!role) {
    body = (
      <div>
        {chooseError && (
          <Alert variant="destructive" className="mb-3">
            <AlertDescription>{chooseError}</AlertDescription>
          </Alert>
        )}
        <div className="flex flex-wrap gap-2">
          <Button disabled={choosing} onClick={() => chooseRole("A")}>I&apos;m Partner A</Button>
          <Button disabled={choosing} onClick={() => chooseRole("B")}>I&apos;m Partner B</Button>
          <Button variant="outline" disabled={choosing} onClick={() => chooseRole("alone")}>
            Practicing alone (I&apos;ll do both roles)
          </Button>
        </div>
      </div>
    );
  } else if (role === "alone") {
    body = (
      <>
        <p className="text-xs text-muted-foreground mb-2">Practicing alone: say both sides aloud, one after the other.</p>
        {aloneStep === 0 && (
          <>
            {renderCard(content.partnerA)}
            <Button onClick={() => setAloneStep(1)}>I said Partner A&apos;s side aloud</Button>
          </>
        )}
        {aloneStep === 1 && (
          <>
            {renderCard(content.partnerB)}
            <Button onClick={() => setAloneStep(2)}>I said Partner B&apos;s side aloud</Button>
          </>
        )}
        {aloneStep === 2 && (
          <>
            {content.modelDialogue && (
              <div className="mb-3">
                <p className="text-xs text-muted-foreground mb-1">Example of how the conversation might sound:</p>
                <pre className="text-sm whitespace-pre-line rounded-md border bg-muted/30 p-3 font-sans">{content.modelDialogue}</pre>
                {dialogueEn && (
                  <button
                    type="button"
                    className="text-xs text-primary hover:underline mt-1"
                    onClick={() => setShowTranslation((v) => !v)}
                  >
                    {showTranslation ? "Hide English translation" : "Show English translation"}
                  </button>
                )}
                {showTranslation && dialogueEn && (
                  <pre className="text-sm whitespace-pre-line rounded-md border p-3 mt-1 font-sans text-muted-foreground">
                    {dialogueEn}
                  </pre>
                )}
              </div>
            )}
            {goalAndSave("self")}
          </>
        )}
      </>
    );
  } else {
    const card = role === "A" ? content.partnerA : content.partnerB;
    body = (
      <>
        <p className="text-xs text-muted-foreground mb-2">
          This is your card only -- don&apos;t show this screen to your partner. Ask each other in German what&apos;s
          missing, and fill in your own blanks from what they say aloud.
        </p>
        {renderCard(card)}
        {!revealed ? (
          <Button onClick={() => setRevealed(true)}>We agreed on a shared activity</Button>
        ) : (
          goalAndSave("partner")
        )}
      </>
    );
  }

  return (
    <div>
      <Prompt exercise={exercise} showEnglish={showEnglish} />
      <p className="text-sm text-muted-foreground mb-3 whitespace-pre-line">{content.instructions}</p>
      {body}
    </div>
  );
}

function SpeakingPrompt({ exercise, onSubmit, showEnglish }) {
  const [revealed, setRevealed] = useState(false);
  const [mode, setMode] = useState(null); // 'alone' | 'partner'
  const rubric = exercise.content?.rubric ?? [];
  const [criteria, toggle] = useRubricCriteria(rubric);
  const dialogue = exercise.content?.modelDialogue;
  const dialogueEn = exercise.content?.modelDialogueEn;
  const [showTranslation, setShowTranslation] = useState(false);
  const roles = useMemo(() => dialogueRoles(dialogue), [dialogue]);
  const parsedDialogue = useMemo(() => parseDialogue(dialogue), [dialogue]);

  return (
    <div>
      <Prompt exercise={exercise} showEnglish={showEnglish} />
      <p className="text-sm text-muted-foreground mb-2">{exercise.content?.instructions}</p>
      {dialogue && (
        <div className="mb-3">
          {roles.length > 1 && (
            <p className="text-xs text-muted-foreground mb-1">
              Roles: {roles.map((r, i) => (
                <Badge key={r} variant="outline" className="ml-1">{String.fromCharCode(65 + i)}: {r}</Badge>
              ))}
            </p>
          )}
          {parsedDialogue ? (
            <DialogueViewer lines={parsedDialogue} translation={dialogueEn} />
          ) : (
            <>
              <pre className="text-sm whitespace-pre-line rounded-md border bg-muted/30 p-3 font-sans" lang="de">{dialogue}</pre>
              {dialogueEn && (
                <button
                  type="button"
                  className="text-xs text-primary hover:underline mt-1"
                  onClick={() => setShowTranslation((v) => !v)}
                >
                  {showTranslation ? "Hide English translation" : "Show English translation"}
                </button>
              )}
              {showTranslation && dialogueEn && (
                <pre className="text-sm whitespace-pre-line rounded-md border p-3 mt-1 font-sans text-muted-foreground">{dialogueEn}</pre>
              )}
            </>
          )}
        </div>
      )}
      {exercise.explanation && <p className="text-xs text-muted-foreground mb-3">{exercise.explanation}</p>}

      {!mode ? (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setMode("alone")}>I rehearsed this alone</Button>
          {roles.length > 1 && (
            <Button variant="outline" onClick={() => setMode("partner")}>I practiced this with a partner</Button>
          )}
        </div>
      ) : !revealed ? (
        <Button onClick={() => setRevealed(true)}>I practiced it aloud</Button>
      ) : rubric.length > 0 ? (
        <>
          <RubricChecklist
            rubric={rubric}
            criteria={criteria}
            onToggle={toggle}
            label={
              mode === "partner"
                ? "Partner feedback (private to you; not a validated pronunciation grade):"
                : "Self-assessment (not an automated pronunciation grade):"
            }
          />
          <Button onClick={() => onSubmit({ assessment: { criteria }, method: mode === "partner" ? "partner" : "self" })}>
            Save
          </Button>
        </>
      ) : (
        <Button onClick={() => onSubmit({ method: mode === "partner" ? "partner" : "self" })}>Save</Button>
      )}
    </div>
  );
}

/**
 * Teaching content for an explanation exercise. Rendered both before and
 * after the learner presses Continue (`acknowledged`), so a resumed or
 * revisited lesson keeps its teaching material -- including interactive
 * blocks such as the alphabet matrix -- available instead of collapsing to
 * a one-line "Got it". Audio inside never calls onSubmit: listening is
 * exploration, not a progress record.
 */
function ExplanationContent({ exercise, showEnglish }) {
  const {
    body,
    examples,
    worked_example: workedExample,
    worked_example_en: workedExampleEn,
    register,
    notes,
    audio_text: audioText,
    interactive,
    blocks,
  } = exercise.content ?? {};
  const dialogue = parseDialogue(workedExample);
  const teachingBlocks = [interactive, ...(Array.isArray(blocks) ? blocks : [])].filter(Boolean);
  return (
    <>
      <Prompt exercise={exercise} showEnglish={showEnglish} />
      {body && <p className="text-sm whitespace-pre-line mb-4">{body}</p>}
      {teachingBlocks.map((block, i) => (
        <div key={i} className="mb-4"><TeachingBlock block={block} /></div>
      ))}
      {audioText && !interactive && <div className="mb-4"><SpeakButton text={audioText} label="Listen" /></div>}
      {workedExample && dialogue && (
        <div className="mb-4"><DialogueViewer lines={dialogue} translation={workedExampleEn} register={register} /></div>
      )}
      {workedExample && !dialogue && (
        <pre className="text-sm whitespace-pre-line rounded-md border bg-muted/30 p-3 mb-4 font-sans" lang="de">
          {workedExample}
        </pre>
      )}
      {examples?.length > 0 && (
        <ul className="space-y-2 mb-4">
          {examples.map((ex, i) => (
            <li key={i} className="text-sm rounded-md border p-2">
              <span className="font-medium" lang="de">{ex.de}</span>
              <span className="text-muted-foreground"> — {ex.en}</span>
              <div className="mt-2"><SpeakButton text={ex.de} label="Listen to the example" /></div>
            </li>
          ))}
        </ul>
      )}
      {notes?.length > 0 && (
        <ul className="text-sm list-disc pl-5 mb-4 text-muted-foreground">
          {notes.map((n, i) => <li key={i}>{n}</li>)}
        </ul>
      )}
    </>
  );
}

function ExplanationCard({ exercise, onSubmit, showEnglish }) {
  return (
    <div>
      <ExplanationContent exercise={exercise} showEnglish={showEnglish} />
      <Button onClick={() => onSubmit({ viewed: true })}>Continue</Button>
    </div>
  );
}

function FlashcardPreview({ exercise, onSubmit, showEnglish }) {
  const count = exercise.content?.vocabulary_ids?.length ?? 0;
  return (
    <div>
      <Prompt exercise={exercise} showEnglish={showEnglish} />
      <p className="text-sm text-muted-foreground mb-4">
        {count} word{count === 1 ? "" : "s"} from this lesson were added to your flashcard deck. Review them any time
        on the Practice page.
      </p>
      <Button onClick={() => onSubmit({ viewed: true })}>Got it</Button>
    </div>
  );
}
