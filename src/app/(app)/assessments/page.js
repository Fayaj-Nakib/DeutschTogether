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
} from "@/lib/queries/assessments";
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
import { ArrowLeft, CheckCircle2, XCircle } from "lucide-react";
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
    { type: "exam", title: "Formal exams", description: "Exam-style, covering a full level." },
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
                      <span className="text-sm">Score: {a.attempt.total_score}/{a.attempt.max_score}</span>
                    ) : (
                      <span className="text-sm text-muted-foreground">{a.assessment_questions?.length ?? 0} questions</span>
                    )}
                    <Button size="sm" onClick={() => router.push(`/assessments?assessment=${a.id}`)}>
                      {a.attempt?.status === "graded" ? "Review" : a.attempt ? "Resume" : "Start"}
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

  useEffect(() => {
    let active = true;
    (async () => {
      setLoadError(null);
      const a = await getAssessmentWithQuestions(supabase, assessmentId);
      if (!active) return;
      setAssessment(a);
      const { data: graded, error: gradedError } = await supabase
        .from("assessment_attempts")
        .select("*")
        .eq("assessment_id", assessmentId)
        .eq("user_id", user.id)
        .eq("status", "graded")
        .maybeSingle();
      if (gradedError) throw gradedError;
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

  async function handleSubmit() {
    for (const q of assessment.assessment_questions) {
      const response = responses[q.id];
      if (response === undefined) continue;
      let score = 0;
      if (q.grading_mode === "auto") {
        if (q.content?.options && typeof response === "number") {
          score = response === q.correct_answer?.index ? Number(q.max_score) : 0;
        } else if (q.correct_answer?.accepted) {
          score = q.correct_answer.accepted.map((s) => s.toLowerCase()).includes(String(response).trim().toLowerCase())
            ? Number(q.max_score)
            : 0;
        }
      } else {
        score = Number(response.selfScore) || 0;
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
    if (finalError) {
      toast.error(`Could not load your result: ${finalError.message}`);
      return;
    }
    setResult(finalAttempt);
    setAnswers(await getAssessmentAnswers(supabase, finalAttempt.id));
    toast.success("Assessment submitted");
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

      {result ? (
        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle>Result</CardTitle></CardHeader>
            <CardContent>
              <p className="text-2xl font-bold">{result.total_score} / {result.max_score}</p>
              <p className="text-sm text-muted-foreground">Submitted {new Date(result.submitted_at).toLocaleString()}</p>
            </CardContent>
          </Card>
          {answers === null ? (
            <Skeleton className="h-32" />
          ) : (
            <AssessmentResultBreakdown assessment={assessment} answers={answers} showEnglish={showEnglish} />
          )}
        </div>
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
          <Button size="lg" className="w-full" onClick={handleSubmit}>
            Submit assessment
          </Button>
        </div>
      )}
    </div>
  );
}

// Mirrors ExerciseFeedback's per-question breakdown for reading/listening
// comprehension exercises, so a graded assessment reads the same way a
// graded lesson does: what you answered, whether it was right, and the
// correct answer when it wasn't -- real remediation signal, not just a
// total score.
function AssessmentResultBreakdown({ assessment, answers, showEnglish }) {
  const answerByQuestion = new Map(answers.map((a) => [a.question_id, a]));
  const questions = (assessment.assessment_questions ?? []).slice().sort((a, b) => a.sort_order - b.sort_order);

  return (
    <div className="space-y-3">
      <h2 className="text-sm font-medium text-muted-foreground">Answer breakdown</h2>
      {questions.map((q) => {
        const answer = answerByQuestion.get(q.id);
        const prompt = showEnglish && q.prompt_en ? q.prompt_en : q.prompt;
        if (!answer) {
          return (
            <Alert key={q.id}>
              <AlertDescription>
                <p className="font-medium">{prompt}</p>
                <p className="text-sm text-muted-foreground mt-1">Not answered.</p>
              </AlertDescription>
            </Alert>
          );
        }
        const isAuto = answer.graded_by === "auto";
        const isCorrect = isAuto ? Number(answer.score) >= Number(q.max_score) : null;
        return (
          <Alert key={q.id} variant={isAuto && !isCorrect ? "destructive" : "default"}>
            {isAuto ? (
              isCorrect ? <CheckCircle2 className="size-4" /> : <XCircle className="size-4" />
            ) : (
              <CheckCircle2 className="size-4" />
            )}
            <AlertDescription>
              <p className="font-medium text-foreground">{prompt}</p>
              <p className="text-sm mt-1">
                Your answer:{" "}
                <strong>
                  {q.content?.options
                    ? (q.content.options[answer.response?.value] ?? "—")
                    : (answer.response?.text ?? answer.response?.value ?? "—")}
                </strong>
              </p>
              {isAuto ? (
                !isCorrect && (
                  <p className="text-sm mt-1">
                    Correct answer:{" "}
                    <strong>
                      {q.content?.options
                        ? (q.content.options[q.correct_answer?.index] ?? q.correct_answer?.accepted?.[0])
                        : q.correct_answer?.accepted?.[0]}
                    </strong>
                  </p>
                )
              ) : (
                <p className="text-sm mt-1">
                  Self-scored: {answer.score}/{q.max_score} (not an automated grade)
                </p>
              )}
            </AlertDescription>
          </Alert>
        );
      })}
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
          onChange={(e) => onChange({ text, selfScore: Number(e.target.value) })}
        />
      </div>
    </div>
  );
}
