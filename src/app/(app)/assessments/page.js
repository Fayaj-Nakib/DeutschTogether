"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/components/providers/auth-provider";
import { useAsyncData } from "@/hooks/use-async-data";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  listAssessments,
  startOrResumeAttempt,
  getAssessmentWithQuestions,
  submitAnswer,
  finalizeAttempt,
  getAssessmentAnswers,
  getLatestGradedAttempt,
  countGradedAttempts,
  getLessonsForUnits,
} from "@/lib/queries/assessments";
import { summarizeAttempt, normalizeAnswer, clampSelfScore } from "@/lib/assessment-summary";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { GermanCharKeys } from "@/components/exercises/german-char-keys";
import { SpeakButton } from "@/components/exercises/speak-button";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/error-state";
import { ArrowLeft, CheckCircle2, CircleDashed, RotateCcw, XCircle } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";

export default function AssessmentsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64" />}>
      <AssessmentsContent />
    </Suspense>
  );
}

function AssessmentsContent() {
  const params = useSearchParams();
  const assessmentId = params.get("assessment");
  return assessmentId ? <AssessmentAttempt assessmentId={assessmentId} /> : <AssessmentList />;
}

function AssessmentList() {
  const { user } = useAuth();
  const supabase = getSupabaseBrowserClient();
  const router = useRouter();
  const {
    data: rows,
    error,
    reload,
  } = useAsyncData(() => {
    if (!user) return Promise.resolve(undefined);
    return listAssessments(supabase, user.id);
  }, [user?.id]);

  if (error) return <ErrorState message={`Could not load assessments: ${error}`} onRetry={reload} />;
  if (rows === undefined) return <Skeleton className="h-64" />;

  const groups = [
    { type: "practice", title: "Practice", description: "Low-stakes, for trying out what you just learned." },
    { type: "checkpoint", title: "Checkpoints", description: "Covers a few units of material together." },
    {
      type: "exam",
      title: "Cumulative review",
      description:
        "A short review across many units. It is practice, not an official Goethe-Institut, telc or ÖSD exam, and it does not certify A1 proficiency.",
    },
  ];

  return (
    <div className="space-y-8">
      <div>
        <p className="eyebrow mb-1">Measure what you can do</p>
        <h1>Assessments</h1>
        <p className="text-muted-foreground mt-1">
          Scoring weights: Speaking 30 &middot; Listening 20 &middot; Reading 15 &middot; Writing 15 &middot;
          Grammar 10 &middot; Vocabulary 10.
        </p>
      </div>
      {groups.map((group) => {
        const groupRows = rows.filter((a) => (a.assessment_type ?? "checkpoint") === group.type);
        if (groupRows.length === 0) return null;
        return (
          <div key={group.type} className="space-y-3">
            <div>
              <h2 className="text-lg font-semibold">{group.title}</h2>
              <p className="text-sm text-muted-foreground">{group.description}</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {groupRows.map((a) => (
                <Card key={a.id}>
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-base">{a.title}</CardTitle>
                      <Badge variant="secondary">{a.cefr_levels?.code}</Badge>
                    </div>
                    <CardDescription>
                      {a.week_number === 0 ? "Optional starting-point diagnostic" : `Unit ${a.week_number}`}
                      {a.recommended_after_week > 0 && (
                        <> &middot; Recommended after Unit {a.recommended_after_week}</>
                      )}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex items-center justify-between">
                    {a.attempt?.status === "graded" ? (
                      <span className="text-sm">
                        Last attempt submitted
                        {a.gradedCount > 1 && <span className="text-muted-foreground"> · {a.gradedCount} attempts</span>}
                      </span>
                    ) : a.attempt ? (
                      <span className="text-sm text-muted-foreground">In progress</span>
                    ) : (
                      <span className="text-sm text-muted-foreground">{a.assessment_questions?.length ?? 0} questions</span>
                    )}
                    <Button size="sm" className="h-10 px-4" onClick={() => router.push(`/assessments?assessment=${a.id}`)}>
                      {a.attempt?.status === "graded" ? "See results" : a.attempt ? "Resume" : "Start"}
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function AssessmentAttempt({ assessmentId }) {
  const { user, profile } = useAuth();
  const showEnglish = profile?.preferred_explanation_language !== "de";
  const supabase = getSupabaseBrowserClient();
  const router = useRouter();
  const [assessment, setAssessment] = useState(undefined);
  const [attempt, setAttempt] = useState(undefined);
  const [responses, setResponses] = useState({});
  const [result, setResult] = useState(null);
  const [answers, setAnswers] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [loadVersion, setLoadVersion] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const [gradedCount, setGradedCount] = useState(0);
  const submittingRef = useRef(false);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoadError(null);
      const a = await getAssessmentWithQuestions(supabase, assessmentId);
      if (!active) return;
      setAssessment(a);
      // A retake in progress takes precedence over showing old results.
      const { data: open, error: openError } = await supabase
        .from("assessment_attempts")
        .select("*")
        .eq("assessment_id", assessmentId)
        .eq("user_id", user.id)
        .eq("status", "in_progress")
        .maybeSingle();
      if (openError) throw openError;
      const graded = open ? null : await getLatestGradedAttempt(supabase, assessmentId, user.id);
      if (!active) return;
      setGradedCount(await countGradedAttempts(supabase, assessmentId, user.id));
      if (!active) return;
      if (graded) {
        setAttempt(graded);
        setResult(graded);
        setAnswers(await getAssessmentAnswers(supabase, graded.id));
      } else {
        const att = await startOrResumeAttempt(supabase, assessmentId, user.id);
        if (active) setAttempt(att);
      }
    })().catch((err) => {
      if (active) setLoadError(err?.message || "Could not load this assessment.");
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assessmentId, user?.id, loadVersion]);

  function setResponse(questionId, value) {
    setResponses((r) => ({ ...r, [questionId]: value }));
  }

  const unansweredCount = (assessment?.assessment_questions ?? []).filter((q) => {
    const r = responses[q.id];
    if (r === undefined || r === "") return true;
    return q.grading_mode !== "auto" && typeof r === "object" && r.selfScore == null && !r.text?.trim();
  }).length;

  async function handleSubmit() {
    if (submittingRef.current) return; // no double submission
    submittingRef.current = true;
    setSubmitting(true);
    setSubmitError(null);
    try {
      for (const q of assessment.assessment_questions) {
        const response = responses[q.id];
        if (response === undefined || response === "") continue;
        let score = 0;
        if (q.grading_mode === "auto") {
          if (q.content?.options && typeof response === "number") {
            score = response === q.correct_answer?.index ? Number(q.max_score) : 0;
          } else if (q.correct_answer?.accepted) {
            score = q.correct_answer.accepted.map(normalizeAnswer).includes(normalizeAnswer(response)) ? Number(q.max_score) : 0;
          }
        } else {
          score = clampSelfScore(response.selfScore, q.max_score) ?? 0;
        }
        const storedResponse = typeof response === "object" ? response : { value: response };
        await submitAnswer(supabase, attempt.id, q.id, storedResponse, score, q.grading_mode);
      }
      await finalizeAttempt(supabase, attempt.id);
      const { data: finalAttempt, error: finalError } = await supabase
        .from("assessment_attempts")
        .select("*")
        .eq("id", attempt.id)
        .single();
      if (finalError) throw finalError;
      setResult(finalAttempt);
      setAnswers(await getAssessmentAnswers(supabase, finalAttempt.id));
      setGradedCount((c) => c + 1);
      toast.success("Assessment submitted");
    } catch (err) {
      // Answers already saved stay saved; submitting again re-saves them safely (upsert).
      setSubmitError(err?.message || "Could not submit. Your answers are kept on this page -- please try again.");
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  async function retake() {
    setSubmitError(null);
    try {
      const fresh = await startOrResumeAttempt(supabase, assessmentId, user.id);
      setAttempt(fresh);
      setResponses({});
      setResult(null);
      setAnswers(null);
    } catch (err) {
      setSubmitError(err?.message || "Could not start a new attempt.");
    }
  }

  if (loadError) {
    return <ErrorState message={`Could not load this assessment: ${loadError}`} onRetry={() => setLoadVersion((v) => v + 1)} />;
  }
  if (assessment === undefined || attempt === undefined) return <Skeleton className="h-64" />;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Button variant="ghost" size="sm" className="-ml-2" onClick={() => router.push("/assessments")}>
        <ArrowLeft className="size-4" /> Back
      </Button>
      <h1>{assessment.title}</h1>
      {assessment.assessment_type === "exam" && (
        <p className="text-sm text-muted-foreground">
          Practice review only: not an official Goethe-Institut, telc or ÖSD exam, and not proof of certified A1 proficiency.
        </p>
      )}
      {submitError && (
        <Alert variant="destructive">
          <AlertDescription>{submitError}</AlertDescription>
        </Alert>
      )}

      {result ? (
        answers === null ? (
          <Skeleton className="h-32" />
        ) : (
          <AssessmentResult
            assessment={assessment}
            attempt={result}
            answers={answers}
            showEnglish={showEnglish}
            gradedCount={gradedCount}
            onRetake={retake}
          />
        )
      ) : (
        <div className="space-y-4">
          {assessment.assessment_questions
            .slice()
            .sort((a, b) => a.sort_order - b.sort_order)
            .map((q) => (
              <Card key={q.id}>
                <CardContent className="pt-6 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-medium">{showEnglish && q.prompt_en ? q.prompt_en : q.prompt}</p>
                      {showEnglish && q.prompt_en && (
                        <p className="text-xs text-muted-foreground mt-0.5">{q.prompt}</p>
                      )}
                    </div>
                    <Badge variant="outline">{q.max_score} pts</Badge>
                  </div>
                  {q.content?.audio_text && (
                    <div className="space-y-2">
                      <SpeakButton text={q.content.audio_text} label="Play question audio" />
                      <p className="text-xs text-muted-foreground">If audio is unavailable, leave this item unanswered and revisit it with a German speaker. This diagnostic does not award mastery.</p>
                    </div>
                  )}
                  {q.content?.options ? (
                    <RadioGroup
                      value={responses[q.id] !== undefined ? String(responses[q.id]) : ""}
                      onValueChange={(v) => setResponse(q.id, Number(v))}
                      className="space-y-1"
                    >
                      {q.content.options.map((opt, i) => (
                        <label key={i} className="flex items-center gap-2 text-sm">
                          <RadioGroupItem value={String(i)} /> {opt}
                        </label>
                      ))}
                    </RadioGroup>
                  ) : q.grading_mode === "auto" ? (
                    <AutoGradedTextAnswer
                      question={q}
                      value={responses[q.id] ?? ""}
                      onChange={(v) => setResponse(q.id, v)}
                    />
                  ) : (
                    <SelfAssessedQuestion question={q} value={responses[q.id]} onChange={(v) => setResponse(q.id, v)} />
                  )}
                </CardContent>
              </Card>
            ))}
          {unansweredCount > 0 && (
            <p className="text-sm text-muted-foreground" role="status">
              {unansweredCount} question{unansweredCount === 1 ? "" : "s"} not answered yet. You can still submit; unanswered
              auto-graded questions score 0.
            </p>
          )}
          <Button size="lg" className="w-full" onClick={handleSubmit} disabled={submitting}>
            {submitting ? "Submitting…" : "Submit assessment"}
          </Button>
        </div>
      )}
    </div>
  );
}

function optionText(q, value) {
  return q.content?.options ? (q.content.options[value] ?? "—") : value;
}

function answerText(q, answer) {
  const r = answer?.response;
  if (!r) return "—";
  if (q.content?.options) return optionText(q, r.value);
  return r.text || r.value || "—";
}

function correctText(q) {
  return q.content?.options ? q.content.options[q.correct_answer?.index] : q.correct_answer?.accepted?.[0];
}

const STATUS_LABEL = {
  correct: "Correct",
  incorrect: "Not correct",
  unanswered: "Not answered",
  self_assessed: "Self-assessed (not automatically graded)",
  added_later: "Added after you took this review",
};

/**
 * Results with separate, honest numbers: the percentage covers only
 * automatically graded questions; self-assessed speaking/writing is shown as
 * its own self-rating. Every item shows the learner's answer, the correct
 * answer and an explanation, and wrong or missing items link to the lessons
 * of the unit that teaches them.
 */
function AssessmentResult({ assessment, attempt, answers, showEnglish, gradedCount, onRetake }) {
  const supabase = getSupabaseBrowserClient();
  const summary = summarizeAttempt(assessment.assessment_questions, answers, attempt);
  const { data: reviewUnits } = useAsyncData(
    () => getLessonsForUnits(supabase, assessment.cefr_level_id, summary.reviewUnits),
    [assessment.id, summary.reviewUnits.join(",")]
  );
  const { auto, self } = summary;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Result</CardTitle>
          <CardDescription>
            Submitted {new Date(attempt.submitted_at).toLocaleString()}
            {gradedCount > 1 && <> · attempt {gradedCount}; earlier results are kept on your Progress page</>}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {auto.total > 0 && (
            <div>
              <p className="text-2xl font-bold" data-testid="auto-score">
                {auto.correct} of {auto.total} correct{auto.percent != null && <> · {auto.percent}%</>}
              </p>
              <p className="text-sm text-muted-foreground">
                Automatically graded questions only ({auto.earned}/{auto.possible} points)
                {auto.unanswered > 0 && <> · {auto.unanswered} not answered (counted as 0)</>}
              </p>
            </div>
          )}
          {self.total > 0 && (
            <p className="text-sm">
              Self-assessed speaking/writing: {self.answered ? `${self.earned}/${self.possible} (your own rating)` : "not rated"}.{" "}
              <span className="text-muted-foreground">
                This is not an automated grade and does not count as demonstrated mastery. Ask a study partner or teacher to
                check it when you can.
              </span>
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" className="h-10" onClick={onRetake}>
              <RotateCcw className="size-4" /> Retake
            </Button>
          </div>
        </CardContent>
      </Card>

      {summary.reviewUnits.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Recommended review</CardTitle>
            <CardDescription>Lessons that teach the questions you missed or skipped.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {(reviewUnits ?? []).map((u) => (
              <div key={u.unit}>
                <p className="text-sm font-medium">Unit {u.unit}: {u.title}</p>
                <ul className="mt-1 space-y-1">
                  {u.lessons.map((l) => (
                    <li key={l.id}>
                      <Link href={`/learn?lesson=${l.id}`} className="text-sm text-primary hover:underline">{l.title}</Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <div className="space-y-3">
        <h2 className="text-sm font-medium text-muted-foreground">Answer review</h2>
        {summary.items.map(({ question: q, answer, status }) => {
          const prompt = showEnglish && q.prompt_en ? q.prompt_en : q.prompt;
          const Icon = status === "correct" ? CheckCircle2 : status === "incorrect" ? XCircle : CircleDashed;
          return (
            <Alert key={q.id} variant={status === "incorrect" ? "destructive" : "default"} data-status={status}>
              <Icon className="size-4" />
              <AlertDescription>
                <p className="font-medium text-foreground">{prompt}</p>
                <p className="text-xs font-medium mt-1">{STATUS_LABEL[status]}</p>
                {status !== "added_later" && (
                  <p className="text-sm mt-1">
                    Your answer: <strong lang="de">{answerText(q, answer)}</strong>
                  </p>
                )}
                {q.grading_mode === "auto" && status !== "correct" && (
                  <p className="text-sm mt-1">
                    Correct answer: <strong lang="de">{correctText(q)}</strong>
                  </p>
                )}
                {status === "self_assessed" && (
                  <p className="text-sm mt-1">Your self-score: {answer.score}/{q.max_score}</p>
                )}
                {q.content?.explanation && <p className="text-sm mt-1">{q.content.explanation}</p>}
                {q.grading_mode !== "auto" && q.rubric && <p className="text-xs mt-1 text-muted-foreground">Rubric: {q.rubric}</p>}
              </AlertDescription>
            </Alert>
          );
        })}
      </div>
    </div>
  );
}

function AutoGradedTextAnswer({ question, value, onChange }) {
  const inputRef = useRef(null);
  return (
    <div>
      <GermanCharKeys targetRef={inputRef} value={value} onInsert={onChange} />
      <Input
        ref={inputRef}
        aria-label={`Your answer: ${question.prompt}`}
        placeholder="Your answer"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

function SelfAssessedQuestion({ question, value, onChange }) {
  const text = value?.text ?? "";
  const selfScore = value?.selfScore;
  const textareaRef = useRef(null);
  return (
    <div className="space-y-2">
      <GermanCharKeys targetRef={textareaRef} value={text} onInsert={(v) => onChange({ text: v, selfScore })} />
      <Textarea
        ref={textareaRef}
        aria-label={`Your answer: ${question.prompt}`}
        placeholder="Write or describe your spoken answer here"
        value={text}
        onChange={(e) => onChange({ text: e.target.value, selfScore })}
      />
      {question.rubric && <p className="text-xs text-muted-foreground">Rubric: {question.rubric}</p>}
      <div className="flex items-center gap-2">
        <label htmlFor={`self-score-${question.id}`} className="text-xs text-muted-foreground">
          Self-score out of {question.max_score}:
        </label>
        <input
          id={`self-score-${question.id}`}
          type="number"
          min={0}
          max={question.max_score}
          className="w-20 rounded-md border px-2 py-1 text-sm"
          value={selfScore ?? ""}
          onChange={(e) => onChange({ text, selfScore: clampSelfScore(e.target.value, question.max_score) })}
        />
      </div>
    </div>
  );
}
