"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/components/providers/auth-provider";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { getLessonDisplayStatus, LESSON_DISPLAY_STATUS, LESSON_STATUS_LABEL } from "@/lib/lesson-status";
import { getCompetencyOverview, getPartnerFeedback, COMPETENCY_MODE_LABEL } from "@/lib/queries/competencies";
import { getWeakGrammarPatterns } from "@/lib/queries/grammar";

const COMPETENCY_STATUS_LABEL = {
  not_started: "Not started",
  practiced: "Practiced",
  demonstrated: "Demonstrated",
  verified: "Verified",
};

const COMPETENCY_STATUS_BADGE_VARIANT = {
  not_started: "outline",
  practiced: "secondary",
  demonstrated: "default",
  verified: "default",
};

// Badge styling per display status -- deliberately not just "default for
// completed, secondary otherwise": that was the confirmed production bug
// (a 53%-scored lesson still read "completed"). needs_practice gets its
// own distinct, non-success-colored treatment.
const PROGRESS_BADGE_VARIANT = {
  [LESSON_DISPLAY_STATUS.MASTERED]: "default",
  [LESSON_DISPLAY_STATUS.NEEDS_PRACTICE]: "secondary",
  [LESSON_DISPLAY_STATUS.IN_PROGRESS]: "secondary",
  [LESSON_DISPLAY_STATUS.NOT_STARTED]: "secondary",
};

export default function ProgressPage() {
  const { user } = useAuth();
  const supabase = getSupabaseBrowserClient();
  const [lessons, setLessons] = useState(undefined);
  const [attempts, setAttempts] = useState(undefined);
  const [mistakes, setMistakes] = useState(undefined);
  const [competencies, setCompetencies] = useState(undefined);
  const [partnerFeedback, setPartnerFeedback] = useState(undefined);
  const [weakGrammarPatterns, setWeakGrammarPatterns] = useState(undefined);
  const [error, setError] = useState(null);

  async function loadAll() {
    const [lessonsRes, attemptsRes, mistakesRes, competenciesResult, partnerFeedbackResult, weakGrammarResult] = await Promise.all([
      supabase
        .from("lesson_progress")
        .select("*, lessons(title, modules(week_number, title))")
        .eq("user_id", user.id)
        .order("updated_at", { ascending: false }),
      supabase
        .from("assessment_attempts")
        .select("*, assessments(title, week_number)")
        .eq("user_id", user.id)
        .order("submitted_at", { ascending: false }),
      // Targeted remediation (Phase 5): exercise_id lets a mistake link
      // straight back to the lesson that caused it, so "review this"
      // means something concrete instead of a bare "mark resolved"
      // checkbox. exercise_id can be null (ON DELETE SET NULL), so this
      // is rendered as optional, not assumed present.
      supabase
        .from("mistake_logs")
        .select("*, exercises(lesson_id, lessons(id, title))")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false }),
      getCompetencyOverview(supabase, user.id).then(
        (data) => ({ data, error: null }),
        (error) => ({ data: null, error })
      ),
      getPartnerFeedback(supabase, user.id).then(
        (data) => ({ data, error: null }),
        (error) => ({ data: null, error })
      ),
      getWeakGrammarPatterns(supabase, user.id).then(
        (data) => ({ data, error: null }),
        (error) => ({ data: null, error })
      ),
    ]);
    const failed = [lessonsRes, attemptsRes, mistakesRes, competenciesResult, partnerFeedbackResult, weakGrammarResult].find(
      (r) => r.error
    );
    if (failed) {
      setError(failed.error.message);
      return;
    }
    setError(null);
    setLessons(lessonsRes.data ?? []);
    setAttempts(attemptsRes.data ?? []);
    setMistakes(mistakesRes.data ?? []);
    setCompetencies(competenciesResult.data ?? []);
    setPartnerFeedback(partnerFeedbackResult.data ?? []);
    setWeakGrammarPatterns(weakGrammarResult.data ?? []);
  }

  useEffect(() => {
    (async () => {
      if (user) await loadAll();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  async function resolveMistake(id) {
    await supabase.from("mistake_logs").update({ resolved: true }).eq("id", id);
    toast.success("Marked as resolved");
    loadAll();
  }

  if (error) return <p className="text-destructive">Could not load your progress: {error}</p>;
  if (lessons === undefined) return <Skeleton className="h-64" />;

  return (
    <div className="space-y-6">
      <div><p className="eyebrow mb-1">Evidence, not guesses</p><h1>Your progress</h1></div>

      <Card>
        <CardHeader><CardTitle className="text-base">Competencies (CEFR A1 can-dos)</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {!competencies || competencies.length === 0 ? (
            <p className="text-sm text-muted-foreground">No competency data yet.</p>
          ) : (
            Object.entries(COMPETENCY_MODE_LABEL).map(([mode, label]) => {
              const inMode = competencies.filter((c) => c.mode === mode);
              if (inMode.length === 0) return null;
              return (
                <div key={mode}>
                  <h3 className="text-sm font-semibold text-muted-foreground mb-2">{label}</h3>
                  <div className="flex flex-wrap gap-2">
                    {inMode.map((c) => (
                      <Badge key={c.id} variant={COMPETENCY_STATUS_BADGE_VARIANT[c.status]} title={c.title}>
                        {c.code}: {COMPETENCY_STATUS_LABEL[c.status]}
                      </Badge>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Grammar patterns needing more practice</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {!weakGrammarPatterns || weakGrammarPatterns.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No recurring grammar mistakes right now -- this fills in once an unresolved mistake is
              logged against an exercise tagged to a specific grammar pattern (e.g. separable verbs,
              the Perfekt tense).
            </p>
          ) : (
            weakGrammarPatterns.map(({ pattern, mistakeCount, lesson }) => (
              <div key={pattern.id} className="border-b last:border-0 py-2 space-y-1">
                <div className="flex items-center justify-between text-sm gap-2">
                  <span>
                    <Badge variant="secondary" className="mr-2">{pattern.code}</Badge>
                    {pattern.title}
                  </span>
                  <span className="text-muted-foreground shrink-0">
                    {mistakeCount} unresolved mistake{mistakeCount === 1 ? "" : "s"}
                  </span>
                </div>
                <p className="text-sm text-muted-foreground">{pattern.description}</p>
                <p className="text-sm italic">
                  {pattern.example_de} <span className="text-muted-foreground not-italic">({pattern.example_en})</span>
                </p>
                {lesson && (
                  <Button size="sm" variant="outline" asChild>
                    <Link href={`/learn?lesson=${lesson.id}`}>Practice again: {lesson.title}</Link>
                  </Button>
                )}
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Feedback from study partners</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {!partnerFeedback || partnerFeedback.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No partner assessments yet. These appear once someone you practiced with assesses a
              speaking competency for you in the Groups page.
            </p>
          ) : (
            partnerFeedback.map((f) => (
              <div key={f.id} className="border-b last:border-0 py-2 space-y-1">
                <div className="flex items-center justify-between text-sm">
                  <span>
                    <Badge variant="outline" className="mr-2">{f.competencies?.code}</Badge>
                    {f.competencies?.title}
                  </span>
                  <Badge variant={f.succeeded ? "default" : "secondary"}>
                    {f.succeeded ? "Could do it" : "Not yet"}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground">
                  From {f.assessed_by?.display_name ?? "a study partner"} &middot;{" "}
                  {new Date(f.recorded_at).toLocaleDateString()}
                </p>
                {f.notes && <p className="text-sm italic">&ldquo;{f.notes}&rdquo;</p>}
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Lesson history</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {lessons.length === 0 ? (
            <p className="text-sm text-muted-foreground">No lessons started yet.</p>
          ) : (
            lessons.map((l) => {
              const displayStatus = getLessonDisplayStatus(l);
              return (
                <div key={l.id} className="flex items-center justify-between text-sm border-b last:border-0 py-2">
                  <span>{l.lessons?.modules?.title} &middot; {l.lessons?.title}</span>
                  <div className="flex items-center gap-2">
                    {l.objective_score != null && (
                      <span className="text-muted-foreground">{Math.round(l.objective_score)}%</span>
                    )}
                    <Badge variant={PROGRESS_BADGE_VARIANT[displayStatus]}>
                      {LESSON_STATUS_LABEL[displayStatus]}
                    </Badge>
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Assessment history</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {attempts.length === 0 ? (
            <p className="text-sm text-muted-foreground">No assessments taken yet.</p>
          ) : (
            attempts.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-x-3 text-sm border-b last:border-0 py-2">
                <span>
                  {a.assessments?.title}
                  {a.submitted_at && (
                    <span className="text-muted-foreground"> · {new Date(a.submitted_at).toLocaleDateString()}</span>
                  )}
                </span>
                <span className="text-muted-foreground">
                  {a.status === "graded"
                    ? a.auto_max_score != null
                      ? `Auto-graded ${Number(a.auto_score)}/${Number(a.auto_max_score)} · ${Number(a.total_score)}/${Number(a.max_score)} points incl. self-ratings`
                      : `${a.total_score}/${a.max_score} points (includes any self-ratings)`
                    : a.status === "in_progress"
                      ? "in progress"
                      : a.status}
                </span>
              </div>
            ))
          )}
          {attempts.length > 0 && (
            <p className="text-xs text-muted-foreground pt-1">
              Open an assessment for its breakdown: automatically graded questions are scored separately from self-assessed
              speaking and writing.
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Mistake log</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {mistakes.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing logged.</p>
          ) : (
            mistakes.map((m) => {
              const lesson = m.exercises?.lessons;
              return (
                <div key={m.id} className="flex items-center justify-between text-sm border-b last:border-0 py-2 gap-2">
                  <div>
                    <Badge variant="outline" className="mr-2">{m.skill_area}</Badge>
                    <span className={m.resolved ? "line-through text-muted-foreground" : ""}>{m.description}</span>
                  </div>
                  {!m.resolved && (
                    <div className="flex items-center gap-1 shrink-0">
                      {lesson && (
                        <Button size="sm" variant="outline" asChild>
                          <Link href={`/learn?lesson=${lesson.id}`}>Practice again: {lesson.title}</Link>
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" onClick={() => resolveMistake(m.id)}>Mark resolved</Button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
}
