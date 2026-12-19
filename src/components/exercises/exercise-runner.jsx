"use client";

import { useMemo, useState } from "react";
import { gradeExercise } from "@/lib/grading";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { SpeakButton } from "@/components/exercises/speak-button";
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
 * maxScore }) once the learner submits. Parent page is responsible for
 * persisting the attempt (exercise_attempts) and any mistake_logs row.
 */
export function ExerciseRunner({ exercise, onComplete }) {
  const [submitted, setSubmitted] = useState(false);
  const [result, setResult] = useState(null);

  function handleSubmit(response) {
    const graded = gradeExercise(exercise, response);
    setResult({ response, ...graded });
    setSubmitted(true);
    onComplete({ response, ...graded });
  }

  if (submitted && result) {
    return <ExerciseFeedback exercise={exercise} result={result} />;
  }

  switch (exercise.type) {
    case "multiple_choice":
      return <MultipleChoice exercise={exercise} onSubmit={handleSubmit} />;
    case "fill_blank":
      return <FillBlank exercise={exercise} onSubmit={handleSubmit} />;
    case "sentence_order":
      return <SentenceOrder exercise={exercise} onSubmit={handleSubmit} />;
    case "reading_comprehension":
      return <Comprehension exercise={exercise} onSubmit={handleSubmit} mode="reading" />;
    case "listening_comprehension":
      return <Comprehension exercise={exercise} onSubmit={handleSubmit} mode="listening" />;
    case "writing_prompt":
      return <WritingPrompt exercise={exercise} onSubmit={handleSubmit} />;
    case "speaking_prompt":
      return <SpeakingPrompt exercise={exercise} onSubmit={handleSubmit} />;
    case "flashcard_set":
      return <FlashcardPreview exercise={exercise} onSubmit={handleSubmit} />;
    case "explanation":
      return <ExplanationCard exercise={exercise} onSubmit={handleSubmit} />;
    default:
      return <p className="text-muted-foreground">Unsupported exercise type.</p>;
  }
}

function ExerciseFeedback({ exercise, result }) {
  if (exercise.type === "explanation") {
    return (
      <Alert>
        <CheckCircle2 className="size-4" />
        <AlertDescription>Got it. Moving on to practice.</AlertDescription>
      </Alert>
    );
  }
  if (result.gradable) {
    return (
      <Alert variant={result.isCorrect ? "default" : "destructive"}>
        {result.isCorrect ? <CheckCircle2 className="size-4" /> : <XCircle className="size-4" />}
        <AlertDescription>
          {result.isCorrect ? "Correct!" : "Not quite."}
          {typeof result.correctCount === "number" && (
            <> You got {result.correctCount}/{result.totalQuestions} right.</>
          )}
          {exercise.explanation && <p className="mt-1 text-sm">{exercise.explanation}</p>}
          {!result.isCorrect && exercise.correct_answer && (
            <p className="mt-1 text-sm font-medium">
              Correct answer: {exercise.correct_answer.sentence || exercise.correct_answer.accepted?.[0] || ""}
            </p>
          )}
        </AlertDescription>
      </Alert>
    );
  }
  return (
    <Alert>
      <CheckCircle2 className="size-4" />
      <AlertDescription>Saved. Compare your answer with the reference below.</AlertDescription>
    </Alert>
  );
}

function Prompt({ exercise }) {
  return <p className="font-medium mb-3">{exercise.prompt}</p>;
}

function MultipleChoice({ exercise, onSubmit }) {
  const [choice, setChoice] = useState(null);
  const options = exercise.content?.options ?? [];
  return (
    <div>
      <Prompt exercise={exercise} />
      <RadioGroup value={choice ?? ""} onValueChange={(v) => setChoice(Number(v))} className="space-y-2">
        {options.map((opt, i) => (
          <label key={i} className="flex items-center gap-2 rounded-md border px-3 py-2 cursor-pointer hover:bg-accent">
            <RadioGroupItem value={String(i)} />
            {opt}
          </label>
        ))}
      </RadioGroup>
      <Button className="mt-4" disabled={choice === null} onClick={() => onSubmit({ index: choice })}>
        Submit
      </Button>
    </div>
  );
}

function FillBlank({ exercise, onSubmit }) {
  const [text, setText] = useState("");
  return (
    <div>
      <Prompt exercise={exercise} />
      <p className="mb-2 font-mono text-sm">{exercise.content?.sentence}</p>
      <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type the missing word" />
      <Button className="mt-4" disabled={!text.trim()} onClick={() => onSubmit({ text })}>
        Submit
      </Button>
    </div>
  );
}

function SentenceOrder({ exercise, onSubmit }) {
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
      <Prompt exercise={exercise} />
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

function Comprehension({ exercise, onSubmit, mode }) {
  const questions = exercise.content?.questions ?? [];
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
      <Prompt exercise={exercise} />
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
            <RadioGroup value={answers[i] ?? ""} onValueChange={(v) => setAnswer(i, Number(v))} className="space-y-1">
              {q.options.map((opt, j) => (
                <label key={j} className="flex items-center gap-2 text-sm">
                  <RadioGroupItem value={String(j)} />
                  {opt}
                </label>
              ))}
            </RadioGroup>
          </div>
        ))}
      </div>
      <Button className="mt-4" disabled={answers.some((a) => a === null)} onClick={() => onSubmit({ answers })}>
        Submit
      </Button>
    </div>
  );
}

function WritingPrompt({ exercise, onSubmit }) {
  const [text, setText] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [selfScore, setSelfScore] = useState(null);
  const rubric = exercise.content?.rubric ?? [];

  if (revealed) {
    return (
      <div>
        <Prompt exercise={exercise} />
        <p className="text-sm whitespace-pre-line rounded-md border bg-muted/30 p-3 mb-3">{text}</p>
        <p className="text-sm font-medium mb-1">Reference answer</p>
        <p className="text-sm whitespace-pre-line rounded-md border p-3 mb-3">{exercise.content?.referenceAnswer}</p>
        {rubric.length > 0 && (
          <ul className="text-sm list-disc pl-5 mb-3 text-muted-foreground">
            {rubric.map((r, i) => <li key={i}>{r}</li>)}
          </ul>
        )}
        <p className="text-sm mb-2">How did you do, honestly?</p>
        <div className="flex gap-2 mb-3">
          {[1, 2, 3, 4, 5].map((n) => (
            <Button key={n} size="sm" variant={selfScore === n ? "default" : "outline"} onClick={() => setSelfScore(n)}>
              {n}
            </Button>
          ))}
        </div>
        <Button disabled={!selfScore} onClick={() => onSubmit({ text, selfScore: (selfScore / 5) * (exercise.points ?? 10) })}>
          Save
        </Button>
      </div>
    );
  }

  return (
    <div>
      <Prompt exercise={exercise} />
      <p className="text-sm text-muted-foreground mb-2">{exercise.content?.instructions}</p>
      <Textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder="Write your answer in German" />
      <Button className="mt-4" disabled={!text.trim()} onClick={() => setRevealed(true)}>
        Compare with reference answer
      </Button>
    </div>
  );
}

function SpeakingPrompt({ exercise, onSubmit }) {
  const [revealed, setRevealed] = useState(false);
  const [selfScore, setSelfScore] = useState(null);
  const rubric = exercise.content?.rubric ?? [];

  return (
    <div>
      <Prompt exercise={exercise} />
      <p className="text-sm text-muted-foreground mb-2">{exercise.content?.instructions}</p>
      {exercise.content?.modelDialogue && (
        <pre className="text-sm whitespace-pre-line rounded-md border bg-muted/30 p-3 mb-3 font-sans">
          {exercise.content.modelDialogue}
        </pre>
      )}
      {rubric.length > 0 && (
        <ul className="text-sm list-disc pl-5 mb-3 text-muted-foreground">
          {rubric.map((r, i) => <li key={i}>{r}</li>)}
        </ul>
      )}
      {exercise.explanation && <p className="text-xs text-muted-foreground mb-3">{exercise.explanation}</p>}
      {!revealed ? (
        <Button onClick={() => setRevealed(true)}>I practiced this aloud</Button>
      ) : (
        <div>
          <p className="text-sm mb-2">Self-assessment (not an automated pronunciation grade):</p>
          <div className="flex gap-2 mb-3">
            {[1, 2, 3, 4, 5].map((n) => (
              <Button key={n} size="sm" variant={selfScore === n ? "default" : "outline"} onClick={() => setSelfScore(n)}>
                {n}
              </Button>
            ))}
          </div>
          <Button disabled={!selfScore} onClick={() => onSubmit({ selfScore: (selfScore / 5) * (exercise.points ?? 10) })}>
            Save
          </Button>
        </div>
      )}
    </div>
  );
}

function ExplanationCard({ exercise, onSubmit }) {
  const { body, examples, worked_example: workedExample, notes } = exercise.content ?? {};
  return (
    <div>
      <Prompt exercise={exercise} />
      {body && <p className="text-sm whitespace-pre-line mb-4">{body}</p>}
      {workedExample && (
        <pre className="text-sm whitespace-pre-line rounded-md border bg-muted/30 p-3 mb-4 font-sans">
          {workedExample}
        </pre>
      )}
      {examples?.length > 0 && (
        <ul className="space-y-2 mb-4">
          {examples.map((ex, i) => (
            <li key={i} className="text-sm rounded-md border p-2">
              <span className="font-medium">{ex.de}</span>
              <span className="text-muted-foreground"> — {ex.en}</span>
            </li>
          ))}
        </ul>
      )}
      {notes?.length > 0 && (
        <ul className="text-sm list-disc pl-5 mb-4 text-muted-foreground">
          {notes.map((n, i) => <li key={i}>{n}</li>)}
        </ul>
      )}
      <Button onClick={() => onSubmit({ viewed: true })}>Continue</Button>
    </div>
  );
}

function FlashcardPreview({ exercise, onSubmit }) {
  const count = exercise.content?.vocabulary_ids?.length ?? 0;
  return (
    <div>
      <Prompt exercise={exercise} />
      <p className="text-sm text-muted-foreground mb-4">
        {count} word{count === 1 ? "" : "s"} from this lesson were added to your flashcard deck. Review them any time
        on the Practice page.
      </p>
      <Button onClick={() => onSubmit({ viewed: true })}>Got it</Button>
    </div>
  );
}
