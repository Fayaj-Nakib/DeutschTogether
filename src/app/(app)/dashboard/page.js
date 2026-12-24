"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/components/providers/auth-provider";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { recommendActivity } from "@/lib/planner";
import { loadDashboardData } from "@/lib/queries/dashboard";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/error-state";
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
  const [retry, setRetry] = useState(0);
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
      setError(null);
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
  }, [user?.id, retry]);

  if (loading) return <DashboardSkeleton />;
  if (error) return <ErrorState message={`Could not load your dashboard: ${error}`} onRetry={() => setRetry((value) => value + 1)} />;
  if (!data) return null;

  const levelLabel = data.enrollment?.courses?.cefr_levels?.code;
  const courseTitle = data.enrollment?.courses?.title;
  const effectiveAvailableMinutes = availableMinutes ?? data.preferences?.available_minutes_per_day ?? 30;
  const recommendation = recommendActivity({
    lesson: data.assignment?.lesson, minutes: effectiveAvailableMinutes,
    dueCount: data.dueFlashcardsCount, weakPatterns: data.remediationGrammarPatterns,
  });
  // Hosted-review finding (2026-12-23): "Recommended now" and "Today's
  // assignment" showed two separate cards with two separate buttons for
  // the exact same lesson in the common new-learner case (no due
  // flashcards, no weak grammar patterns yet) -- the "duplicated learning
  // actions" this phase's review flagged. recommendActivity() only picks
  // a *different* action (focused flashcard review, or practicing a
  // different lesson a weak grammar pattern appears in) when one is
  // actually warranted; otherwise its own lesson branch always points at
  // the same assignment lesson. When that's the case, the richer "Today's
  // assignment" card below (module, time estimate, skill badges) is the
  // single call to action; the redundant top card is suppressed rather
  // than duplicated.
  const recommendationIsAssignmentLesson = Boolean(
    data.assignment?.lesson && recommendation.href === `/learn?lesson=${data.assignment.lesson.id}`
  );

  return (
    <div className="space-y-8">
      <div>
        <p className="eyebrow mb-1">Today</p>
        <h1>{data.completedExercisesCount > 0 ? "Welcome back" : "Welcome"}, {profile?.display_name?.trim() || "learner"}</h1>
        {data.completedExercisesCount === 0 && <p className="text-muted-foreground">Your first step is a short lesson. Progress and review cards will appear as you practice.</p>}
        <p className="text-muted-foreground mt-1">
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

      {/* Asymmetric bento: the recommended activity gets the dominant
          surface (it is the one decision that matters most right now,
          per the dashboard philosophy in the brief); the four counters
          ride along as a compact rail rather than four identical cards
          competing for the same attention. */}
      <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <section className="atelier-panel p-5 sm:p-7">
          {!recommendationIsAssignmentLesson && (
            <div className="mb-5 space-y-3" aria-live="polite" aria-atomic="true">
              <p className="eyebrow">Recommended now</p>
              <h2 className="text-2xl">{recommendation.title}</h2>
              <p className="text-sm leading-relaxed text-muted-foreground">{recommendation.description}</p>
              <Button asChild size="lg" className="bg-terracotta text-terracotta-foreground hover:bg-terracotta/90">
                <Link href={recommendation.href}>{recommendation.action}</Link>
              </Button>
            </div>
          )}
          <div className={recommendationIsAssignmentLesson ? "" : "atelier-rule pt-4"}>
          <div className="flex items-center justify-between gap-2 mb-1">
            <h2 className="text-lg font-medium">Today&apos;s assignment</h2>
            <span className="eyebrow">From your plan</span>
          </div>
          {data.assignment?.lesson ? (
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mt-3">
              <div>
                <p className="font-medium text-base">{data.assignment.lesson.title}</p>
                <p className="text-sm text-muted-foreground mt-0.5">
                  {data.assignment.lesson.modules?.title} &middot; ~{data.assignment.lesson.estimated_minutes} min
                </p>
                <div className="flex gap-1.5 mt-2.5 flex-wrap">
                  {(data.assignment.lesson.skill_focus ?? []).map((s) => (
                    <Badge key={s} variant="secondary">{SKILL_LABELS[s] ?? s}</Badge>
                  ))}
                </div>
              </div>
              <Button asChild variant="outline" className="shrink-0">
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
            <div className="flex flex-col sm:flex-row sm:items-center justify-between mt-3 gap-3">
              <p className="text-muted-foreground">No new lesson is waiting. Explore your learning path or revisit a skill.</p>
              <Button asChild variant="outline" className="shrink-0">
                <Link href="/learn">Browse curriculum</Link>
              </Button>
            </div>
          )}
          </div>
          {data.dueFlashcardsCount > 0 && (
            <div className="mt-4 flex items-center justify-between rounded-lg border border-border/80 bg-muted/40 px-4 py-3">
              <p className="text-sm">
                <strong>{data.dueFlashcardsCount}</strong> spaced review{data.dueFlashcardsCount === 1 ? "" : "s"} due
              </p>
              <Button asChild size="sm" variant="secondary">
                <Link href="/practice">Review now</Link>
              </Button>
            </div>
          )}
            <div className="mt-5 atelier-rule pt-4" role="group" aria-label="Available study time">
              <p className="text-sm text-muted-foreground mb-2">How much time do you have right now?</p>
              <div className="flex flex-wrap gap-2">
                {TIME_OPTIONS.map((m) => (
                  <Button
                    key={m}
                    size="sm"
                    variant={effectiveAvailableMinutes === m ? "default" : "outline"}
                    aria-pressed={effectiveAvailableMinutes === m}
                    onClick={() => chooseAvailableMinutes(m)}
                  >
                    ~{m} min
                  </Button>
                ))}
              </div>
            </div>
        </section>

        <div className="grid grid-cols-2 gap-3 content-start">
          <StatTile icon={<BookOpen className="size-4" />} label="Lessons mastered" value={data.masteredLessonsCount} />
          <StatTile icon={<Clock className="size-4" />} label="Study minutes (est.)" value={data.studyMinutes} />
          <StatTile icon={<Repeat2 className="size-4" />} label="Flashcards due" value={data.dueFlashcardsCount} />
          <StatTile icon={<Users className="size-4" />} label="Upcoming sessions" value={data.upcomingSessions.length} />
          {data.demonstratedElsewhereCount > 0 && (
            <StatTile
              icon={<Sparkles className="size-4" />}
              label="Also demonstrated"
              value={data.demonstratedElsewhereCount}
              className="col-span-2"
            />
          )}
        </div>
      </div>

      {data.remediationGrammarPatterns.length > 0 && (
        <section className="atelier-panel p-5 sm:p-7">
          <div className="flex items-center gap-2 mb-1">
            <Target className="size-4 text-terracotta" />
            <h2 className="text-lg font-medium">Needs practice</h2>
          </div>
          <p className="text-sm text-muted-foreground mb-3">
            Grammar patterns you keep getting wrong, already queued in your flashcard reviews.
          </p>
          <div className="space-y-0">
            {data.remediationGrammarPatterns.map(({ pattern, mistakeCount }) => (
              <div key={pattern.id} className="flex items-center justify-between gap-3 text-sm atelier-rule py-2.5 first:border-t-0 first:pt-0">
                <span>
                  <Badge variant="secondary" className="mr-2">{pattern.code}</Badge>
                  {pattern.title}
                </span>
                <span className="text-muted-foreground shrink-0">
                  {mistakeCount} unresolved mistake{mistakeCount === 1 ? "" : "s"}
                </span>
              </div>
            ))}
          </div>
          <Button asChild size="sm" variant="secondary" className="mt-3">
            <Link href="/practice">Review now</Link>
          </Button>
        </section>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        {data.competencyProgressByMode.length > 0 && (
          <section className="atelier-panel p-5 sm:p-7">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-medium">Competency progress</h2>
              <Link href="/progress" className="text-xs text-primary hover:underline shrink-0">
                See full breakdown
              </Link>
            </div>
            <p className="text-sm text-muted-foreground mt-1 mb-3">
              {data.competencyTotals.demonstrated} of {data.competencyTotals.total} A1 can-do skills demonstrated with
              real, independent evidence (not self-assessment alone).
            </p>
            <div className="space-y-3">
              {data.competencyProgressByMode.map(({ mode, label, demonstrated, total }) => (
                <div key={mode}>
                  <div className="flex justify-between text-sm mb-1">
                    <span>{label}</span>
                    <span className="text-muted-foreground">{demonstrated}/{total}</span>
                  </div>
                  <Progress value={(demonstrated / total) * 100} aria-label={`${label}: ${demonstrated} of ${total} demonstrated`} />
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="atelier-panel p-5 sm:p-7">
          <h2 className="text-base font-medium">Skill progress</h2>
          <p className="text-sm text-muted-foreground mt-1 mb-3">Based on your own exercise attempts.</p>
          <div className="space-y-3">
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
          </div>
        </section>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="atelier-panel p-5 sm:p-7">
          <div className="flex items-center gap-2">
            <AlertTriangle className="size-4 text-terracotta" />
            <h2 className="text-base font-medium">Recent mistakes to revisit</h2>
          </div>
          <div className="mt-3">
            {data.recentMistakes.length === 0 ? (
              <p className="text-sm text-muted-foreground">No open mistakes logged. Nice work!</p>
            ) : (
              <ul className="space-y-2">
                {data.recentMistakes.map((m) => (
                  <li key={m.id} className="text-sm border-l-2 border-terracotta/40 pl-3">
                    <span className="font-medium">{SKILL_LABELS[m.skill_area] ?? m.skill_area}:</span> {m.description}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="atelier-panel p-5 sm:p-7">
          <h2 className="text-base font-medium">Upcoming partner sessions</h2>
          <div className="mt-3">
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
          </div>
        </section>
      </div>
    </div>
  );
}

function StatTile({ icon, label, value, className = "" }) {
  return (
    <div className={`atelier-panel p-4 ${className}`}>
      <div className="flex items-center gap-2 text-muted-foreground text-xs mb-1.5">
        {icon} {label}
      </div>
      <p className="text-2xl font-[var(--font-display)]">{value}</p>
    </div>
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
