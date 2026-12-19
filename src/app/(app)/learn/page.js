"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/components/providers/auth-provider";
import { useAsyncData } from "@/hooks/use-async-data";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  listEnrolledCourseTree,
  listPublishedCourses,
  enrollInCourse,
  getLessonDetail,
  recordAttempt,
  logMistake,
  markLessonProgress,
  addVocabularyToFlashcards,
} from "@/lib/queries/curriculum";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/error-state";
import { ExerciseRunner } from "@/components/exercises/exercise-runner";
import { CheckCircle2, Circle, CircleDot, ArrowLeft, ExternalLink } from "lucide-react";
import { toast } from "sonner";

export default function LearnPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64" />}>
      <LearnContent />
    </Suspense>
  );
}

function LearnContent() {
  const params = useSearchParams();
  const lessonId = params.get("lesson");
  return lessonId ? <LessonDetail lessonId={lessonId} /> : <CurriculumBrowser />;
}

function CurriculumBrowser() {
  const { user } = useAuth();
  const supabase = getSupabaseBrowserClient();

  const {
    data: tree,
    error,
    reload,
  } = useAsyncData(() => {
    if (!user) return Promise.resolve(undefined);
    return listEnrolledCourseTree(supabase, user.id);
  }, [user?.id]);

  if (error) return <ErrorState message={`Could not load your curriculum: ${error}`} onRetry={reload} />;
  if (tree === undefined) return <Skeleton className="h-64" />;
  if (tree === null) {
    return <CourseEnrollment onEnrolled={reload} />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{tree.course?.title}</h1>
        <p className="text-muted-foreground">{tree.course?.cefr_levels?.title}</p>
      </div>
      <div className="space-y-4">
        {tree.modules.map((m) => (
          <Card key={m.id}>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">{m.title}</CardTitle>
                {m.status === "planned" && <Badge variant="outline">Planned</Badge>}
              </div>
              {m.description && <CardDescription>{m.description}</CardDescription>}
            </CardHeader>
            {m.lessons.length > 0 && (
              <CardContent className="space-y-1">
                {m.lessons.map((l) => (
                  <LessonRow key={l.id} lesson={l} />
                ))}
              </CardContent>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}

function CourseEnrollment({ onEnrolled }) {
  const { user } = useAuth();
  const supabase = getSupabaseBrowserClient();
  const [enrollingId, setEnrollingId] = useState(null);

  const {
    data: courses,
    error,
    reload,
  } = useAsyncData(() => listPublishedCourses(supabase), []);

  async function handleEnroll(courseId) {
    setEnrollingId(courseId);
    try {
      await enrollInCourse(supabase, user.id, courseId);
      toast.success("You're enrolled! Loading your course...");
      onEnrolled();
    } catch (err) {
      toast.error(`Couldn't enroll: ${err.message ?? "please try again."}`);
    } finally {
      setEnrollingId(null);
    }
  }

  if (error) return <ErrorState message={`Could not load available courses: ${error}`} onRetry={reload} />;
  if (courses === undefined) return <Skeleton className="h-48" />;

  if (courses.length === 0) {
    return <p className="text-muted-foreground">No courses are available to enroll in right now. Check back soon.</p>;
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Choose a course</h1>
        <p className="text-muted-foreground">Pick a course to start learning. You can change this later.</p>
      </div>
      <div className="space-y-3">
        {courses.map((c) => (
          <Card key={c.id}>
            <CardHeader>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <CardTitle className="text-base">{c.title}</CardTitle>
                  {c.cefr_levels?.title && <CardDescription>{c.cefr_levels.title}</CardDescription>}
                </div>
                <Button onClick={() => handleEnroll(c.id)} disabled={enrollingId === c.id}>
                  {enrollingId === c.id ? "Enrolling..." : "Enroll"}
                </Button>
              </div>
            </CardHeader>
            {c.description && (
              <CardContent>
                <p className="text-sm text-muted-foreground">{c.description}</p>
              </CardContent>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}

function LessonRow({ lesson }) {
  const router = useRouter();
  const status = lesson.progress?.status ?? "not_started";
  const Icon = status === "completed" ? CheckCircle2 : status === "in_progress" ? CircleDot : Circle;
  const disabled = lesson.status !== "published";

  return (
    <button
      disabled={disabled}
      onClick={() => router.push(`/learn?lesson=${lesson.id}`)}
      className="w-full flex items-center justify-between rounded-md px-3 py-2 text-left hover:bg-accent disabled:opacity-50 disabled:hover:bg-transparent"
    >
      <span className="flex items-center gap-2 text-sm">
        <Icon className={`size-4 ${status === "completed" ? "text-primary" : "text-muted-foreground"}`} />
        {lesson.title}
      </span>
      <span className="text-xs text-muted-foreground">
        {disabled ? "Coming soon" : `~${lesson.estimated_minutes} min`}
      </span>
    </button>
  );
}

function LessonDetail({ lessonId }) {
  const { user } = useAuth();
  const supabase = getSupabaseBrowserClient();
  const [index, setIndex] = useState(0);
  const [doneCount, setDoneCount] = useState(0);

  const { data: detail, error, reload } = useAsyncData(() => getLessonDetail(supabase, lessonId), [lessonId]);

  useEffect(() => {
    if (user && lessonId) {
      markLessonProgress(supabase, { userId: user.id, lessonId, status: "in_progress" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, lessonId]);

  const handleComplete = useCallback(
    async (exercise, result) => {
      await recordAttempt(supabase, {
        userId: user.id,
        exerciseId: exercise.id,
        response: result.response,
        isCorrect: result.isCorrect,
        score: result.score,
      });

      if (result.gradable && result.isCorrect === false) {
        await logMistake(supabase, {
          userId: user.id,
          exerciseId: exercise.id,
          skillArea: exercise.skill,
          description: exercise.prompt,
        });
      }

      if (exercise.type === "flashcard_set") {
        await addVocabularyToFlashcards(supabase, user.id, exercise.content?.vocabulary_ids ?? []);
      }

      setDoneCount((c) => c + 1);
    },
    [supabase, user]
  );

  async function finishLesson() {
    await markLessonProgress(supabase, { userId: user.id, lessonId, status: "completed" });
    toast.success("Lesson completed!");
  }

  if (error) return <ErrorState message={`Could not load this lesson: ${error}`} onRetry={reload} />;
  if (detail === undefined) return <Skeleton className="h-64" />;
  if (!detail?.lesson) return <p>Lesson not found.</p>;

  const { lesson, exercises, resources } = detail;
  const allDone = exercises.length > 0 && doneCount >= exercises.length;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Button variant="ghost" size="sm" asChild className="-ml-2">
        <a href="/learn"><ArrowLeft className="size-4" /> Back to curriculum</a>
      </Button>

      <div>
        <h1 className="text-2xl font-bold">{lesson.title}</h1>
        <p className="text-muted-foreground">{lesson.description}</p>
      </div>

      <div className="space-y-6">
        {exercises.map((ex, i) => (
          <Card key={ex.id} className={i > index ? "opacity-50 pointer-events-none" : ""}>
            <CardContent className="pt-6">
              <ExerciseRunner
                exercise={ex}
                onComplete={(result) => {
                  handleComplete(ex, result);
                  setIndex((idx) => Math.max(idx, i + 1));
                }}
              />
            </CardContent>
          </Card>
        ))}
      </div>

      {resources.length > 0 && (
        <Card>
          <CardHeader><CardTitle className="text-base">Related resources</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {resources.map((r) => (
              <a key={r.id} href={r.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-sm text-primary hover:underline">
                <ExternalLink className="size-3.5" /> {r.title} <span className="text-muted-foreground">({r.provider})</span>
              </a>
            ))}
          </CardContent>
        </Card>
      )}

      {allDone && (
        <Button size="lg" className="w-full" onClick={finishLesson}>
          Mark lesson complete
        </Button>
      )}
    </div>
  );
}
