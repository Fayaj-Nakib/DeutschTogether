"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/components/providers/auth-provider";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { loadDashboardData } from "@/lib/queries/dashboard";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Progress } from "@/components/ui/progress";
import { BookOpen, Repeat2, Users, Clock, AlertTriangle, Sparkles, Target } from "lucide-react";
import { getLessonDisplayStatus, LESSON_DISPLAY_STATUS } from "@/lib/lesson-status";

const ASSIGNMENT_BUTTON_LABEL = {
  [LESSON_DISPLAY_STATUS.MASTERED]: "Review lesson",
  [LESSON_DISPLAY_STATUS.ALREADY_DEMONSTRATED]: "Review lesson",
  [LESSON_DISPLAY_STATUS.NEEDS_PRACTICE]: "Continue practicing",
  [LESSON_DISPLAY_STATUS.IN_PROGRESS]: "Resume lesson",
  [LESSON_DISPLAY_STATUS.NOT_STARTED]: "Start lesson",
};

const SKILL_LABELS = {
  speaking: "Speaking",
  listening: "Listening",
  reading: "Reading",
  writing: "Writing",
  grammar: "Grammar",
  vocabulary: "Vocabulary",
  pronunciation: "Pronunciation",
};

const TIME_OPTIONS = [15, 30, 45, 60];

function readStoredAvailableMinutes(userId) {
  if (typeof window === "undefined" || !userId) return null;
  const stored = window.localStorage.getItem(`dt_available_minutes_${userId}`);
  return stored ? Number(stored) : null;
}

export default function DashboardPage() {
  const { user, profile } = useAuth();
  const supabase = getSupabaseBrowserClient();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  // Phase 7 "available time" planner input: a session is one whole lesson
  // (20-40 min), so there's no content-level unit to swap in for a
  // shorter session yet -- this doesn't re-scope what's assigned, it
  // gives the learner an honest answer to "can I finish this right now?"
  // using data already on this page (estimated_minutes, due flashcards,
  // and pause/resume). Stored in localStorage, not a DB column: it's a
  // same-device-only, zero-backend-cost preference, not a durable
  // per-user fact. Derived at render time (merged with an explicit
  // in-session override via Math.max-style precedence) rather than
  // synced via a useEffect + setState, the same fix as the lesson
  // pause/resume feature used for the same lint rule.
  const [overrideMinutes, setOverrideMinutes] = useState(null);
  const availableMinutes = overrideMinutes ?? readStoredAvailableMinutes(user?.id);

  function chooseAvailableMinutes(minutes) {
    setOverrideMinutes(minutes);
    if (user?.id && typeof window !== "undefined") {
      window.localStorage.setItem(`dt_available_minutes_${user.id}`, String(minutes));
    }
  }

  useEffect(() => {
    if (!user) return;
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const d = await loadDashboardData(supabase, user.id, profile?.timezone || "UTC");
        if (active) setData(d);
      } catch (e) {
        if (active) setError(e.message);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  if (loading) return <DashboardSkeleton />;
  if (error) return <p className="text-destructive">Could not load your dashboard: {error}</p>;
  if (!data) return null;

  const levelLabel = data.enrollment?.courses?.cefr_levels?.code;
  const courseTitle = data.enrollment?.courses?.title;
  const lessonMinutes = data.assignment?.lesson?.estimated_minutes ?? null;
  // Falls back to the learner's own stated daily budget (set at onboarding,
  // editable in Settings) before this session has an explicit answer of
  // its own -- the picker below still lets them override it per-session,
  // but there's no reason to start from a blank slate when they already
  // told the app how much time they usually have.
  const effectiveAvailableMinutes = availableMinutes ?? data.preferences?.available_minutes_per_day ?? null;
  const weakPatternNames = data.remediationGrammarPatterns.map((p) => p.pattern.title);
  const timeRecommendation =
    effectiveAvailableMinutes != null && lessonMinutes != null
      ? effectiveAvailableMinutes >= lessonMinutes
        ? `You have enough time to finish today's lesson (~${lessonMinutes} min) in one sitting.`
        : data.dueFlashcardsCount > 0
          ? weakPatternNames.length > 0
            ? `That's less than today's lesson usually takes (~${lessonMinutes} min). Short on time? Review your ${data.dueFlashcardsCount} due flashcard${data.dueFlashcardsCount === 1 ? "" : "s"} first -- it'll prioritize ${weakPatternNames.join(" and ")}, which you've been getting wrong -- and come back to the full lesson later; it remembers exactly where you left off.`
            : `That's less than today's lesson usually takes (~${lessonMinutes} min). Short on time? Review your ${data.dueFlashcardsCount} due flashcard${data.dueFlashcardsCount === 1 ? "" : "s"} instead, and come back to the full lesson later -- it remembers exactly where you left off.`
          : `That's less than today's lesson usually takes (~${lessonMinutes} min). No problem -- start it now and pause whenever you need to; it remembers exactly where you left off.`
      : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Welcome back, {profile?.display_name || "learner"} 👋</h1>
        <p className="text-muted-foreground">
          {courseTitle ? (
            <>
              {courseTitle}
              {levelLabel ? ` · ${levelLabel}` : ""}
              {data.currentUnit ? ` · Unit ${data.currentUnit}` : ""}
            </>
          ) : (
            "No active course yet -- visit Learn to get started."
          )}
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={<BookOpen className="size-4" />} label="Lessons mastered" value={data.masteredLessonsCount} />
        {data.demonstratedElsewhereCount > 0 && (
          <StatCard
            icon={<Sparkles className="size-4" />}
            label="Also demonstrated"
            value={data.demonstratedElsewhereCount}
          />
        )}
        <StatCard icon={<Clock className="size-4" />} label="Study minutes (est.)" value={data.studyMinutes} />
        <StatCard icon={<Repeat2 className="size-4" />} label="Flashcards due" value={data.dueFlashcardsCount} />
        <StatCard icon={<Users className="size-4" />} label="Upcoming sessions" value={data.upcomingSessions.length} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Today&apos;s assignment</CardTitle>
          <CardDescription>Generated from your current progress and schedule.</CardDescription>
        </CardHeader>
        <CardContent>
          {data.assignment?.lesson ? (
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <p className="font-medium">{data.assignment.lesson.title}</p>
                <p className="text-sm text-muted-foreground">
                  {data.assignment.lesson.modules?.title} &middot; ~{data.assignment.lesson.estimated_minutes} min
                </p>
                <div className="flex gap-1 mt-2 flex-wrap">
                  {(data.assignment.lesson.skill_focus ?? []).map((s) => (
                    <Badge key={s} variant="secondary">{SKILL_LABELS[s] ?? s}</Badge>
                  ))}
                </div>
              </div>
              <Button asChild>
                <Link href={`/learn?lesson=${data.assignment.lesson.id}`}>
                  {
                    ASSIGNMENT_BUTTON_LABEL[
                      getLessonDisplayStatus(data.assignment.lessonProgress, {
                        alreadyCoveredElsewhere: data.assignment.alreadyCoveredElsewhere,
                      })
                    ]
                  }
                </Link>
              </Button>
            </div>
          ) : (
            <div className="flex items-center justify-between">
              <p className="text-muted-foreground">No lesson assigned yet. Enroll in a course to get started.</p>
              <Button asChild variant="outline">
                <Link href="/learn">Browse curriculum</Link>
              </Button>
            </div>
          )}
          {data.dueFlashcardsCount > 0 && (
            <div className="mt-4 flex items-center justify-between rounded-md border bg-muted/40 px-4 py-3">
              <p className="text-sm">
                <strong>{data.dueFlashcardsCount}</strong> vocabulary review{data.dueFlashcardsCount === 1 ? "" : "s"} due
              </p>
              <Button asChild size="sm" variant="secondary">
                <Link href="/practice">Review now</Link>
              </Button>
            </div>
          )}
          {data.assignment?.lesson && (
            <div className="mt-4 border-t pt-4">
              <p className="text-sm text-muted-foreground mb-2">How much time do you have right now?</p>
              <div className="flex flex-wrap gap-2">
                {TIME_OPTIONS.map((m) => (
                  <Button
                    key={m}
                    size="sm"
                    variant={effectiveAvailableMinutes === m ? "default" : "outline"}
                    onClick={() => chooseAvailableMinutes(m)}
                  >
                    ~{m} min
                  </Button>
                ))}
              </div>
              {timeRecommendation && <p className="text-sm mt-3">{timeRecommendation}</p>}
            </div>
          )}
        </CardContent>
      </Card>

      {data.remediationGrammarPatterns.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Target className="size-4" /> Needs practice
            </CardTitle>
            <CardDescription>
              Grammar patterns you keep getting wrong, already queued in your flashcard reviews.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.remediationGrammarPatterns.map(({ pattern, mistakeCount }) => (
              <div key={pattern.id} className="flex items-center justify-between gap-3 text-sm border-b last:border-0 py-2">
                <span>
                  <Badge variant="secondary" className="mr-2">{pattern.code}</Badge>
                  {pattern.title}
                </span>
                <span className="text-muted-foreground shrink-0">
                  {mistakeCount} unresolved mistake{mistakeCount === 1 ? "" : "s"}
                </span>
              </div>
            ))}
            <Button asChild size="sm" variant="secondary" className="mt-1">
              <Link href="/practice">Review now</Link>
            </Button>
          </CardContent>
        </Card>
      )}

      {data.competencyProgressByMode.length > 0 && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-base">Competency progress</CardTitle>
              <Link href="/progress" className="text-xs text-primary hover:underline shrink-0">
                See full breakdown
              </Link>
            </div>
            <CardDescription>
              {data.competencyTotals.demonstrated} of {data.competencyTotals.total} A1 can-do skills demonstrated with
              real, independent evidence (not self-assessment alone).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.competencyProgressByMode.map(({ mode, label, demonstrated, total }) => (
              <div key={mode}>
                <div className="flex justify-between text-sm mb-1">
                  <span>{label}</span>
                  <span className="text-muted-foreground">{demonstrated}/{total}</span>
                </div>
                <Progress value={(demonstrated / total) * 100} aria-label={`${label}: ${demonstrated} of ${total} demonstrated`} />
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Skill progress</CardTitle>
            <CardDescription>Based on your own exercise attempts.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {Object.entries(data.skillStats).map(([skill, stat]) => {
              const pct = stat.attempts ? Math.round((stat.correct / stat.attempts) * 100) : 0;
              return (
                <div key={skill}>
                  <div className="flex justify-between text-sm mb-1">
                    <span>{SKILL_LABELS[skill]}</span>
                    <span className="text-muted-foreground">
                      {stat.attempts ? `${pct}% (${stat.attempts} attempt${stat.attempts === 1 ? "" : "s"})` : "No data yet"}
                    </span>
                  </div>
                  <Progress
                    value={pct}
                    aria-label={`${SKILL_LABELS[skill]}: ${stat.attempts ? `${pct}% correct across ${stat.attempts} attempts` : "no data yet"}`}
                  />
                </div>
              );
            })}
            {data.weakestSkill && (
              <p className="text-sm text-muted-foreground pt-2">
                Recommended revision focus: <strong>{SKILL_LABELS[data.weakestSkill]}</strong>
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <AlertTriangle className="size-4" /> Recent mistakes to revisit
            </CardTitle>
          </CardHeader>
          <CardContent>
            {data.recentMistakes.length === 0 ? (
              <p className="text-sm text-muted-foreground">No open mistakes logged. Nice work!</p>
            ) : (
              <ul className="space-y-2">
                {data.recentMistakes.map((m) => (
                  <li key={m.id} className="text-sm border-l-2 pl-3">
                    <span className="font-medium">{SKILL_LABELS[m.skill_area] ?? m.skill_area}:</span> {m.description}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Upcoming partner sessions</CardTitle>
        </CardHeader>
        <CardContent>
          {data.upcomingSessions.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No sessions scheduled. <Link href="/groups" className="underline">Visit your study group</Link> to plan one.
            </p>
          ) : (
            <ul className="space-y-2">
              {data.upcomingSessions.map((s) => (
                <li key={s.id} className="flex justify-between text-sm">
                  <span>{s.study_groups?.name} &middot; {s.topic || "Practice session"}</span>
                  <span className="text-muted-foreground">
                    {new Date(s.scheduled_at).toLocaleString(undefined, {
                      weekday: "short",
                      month: "short",
                      day: "numeric",
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function StatCard({ icon, label, value }) {
  return (
    <Card>
      <CardContent className="pt-6">
        <div className="flex items-center gap-2 text-muted-foreground text-sm mb-1">
          {icon} {label}
        </div>
        <p className="text-2xl font-bold">{value}</p>
      </CardContent>
    </Card>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-8 w-64" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-24" />
        ))}
      </div>
      <Skeleton className="h-40" />
    </div>
  );
}
