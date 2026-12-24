"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/components/providers/auth-provider";
import { useAsyncData } from "@/hooks/use-async-data";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  listEnrolledCourseTree,
  setFoundationsSkipped,
  listPublishedCourses,
  enrollInCourse,
  getLessonDetail,
  chooseInformationGapRole,
  recordAttempt,
  syncCompetencyEvidenceForAttempt,
  logMistake,
  markLessonInProgress,
  completeLesson,
  getLessonResults,
  getNextLessonId,
  addVocabularyToFlashcards,
} from "@/lib/queries/curriculum";
import { scheduleCompetencyReview } from "@/lib/queries/competencies";
import { scheduleGrammarPatternReview } from "@/lib/queries/grammar";
import { getAlreadyCoveredLessonIds } from "@/lib/planner";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Progress } from "@/components/ui/progress";
import { ErrorState } from "@/components/ui/error-state";
import { ExerciseRunner } from "@/components/exercises/exercise-runner";
import { getLessonDisplayStatus, LESSON_DISPLAY_STATUS, LESSON_STATUS_LABEL } from "@/lib/lesson-status";
import { EXERCISE_STAGE_ORDER, EXERCISE_STAGE_LABEL, EXERCISE_STAGE_SHORT_LABEL, stagesPresentIn } from "@/lib/exercise-stage";
import { CheckCircle2, Circle, CircleDot, CircleAlert, Sparkles, ArrowLeft, ExternalLink } from "lucide-react";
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
  const router = useRouter();
  const { user } = useAuth();
  const supabase = getSupabaseBrowserClient();
  const [savingFoundationChoice, setSavingFoundationChoice] = useState(false);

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
  const firstCoreLesson = tree.modules.find((m) => m.week_number === 1)?.lessons.find((l) => l.status === "published");

  async function changeFoundationChoice() {
    setSavingFoundationChoice(true);
    try {
      await setFoundationsSkipped(supabase, user.id, !tree.foundationsSkipped);
      reload();
      toast.success("Future daily plans updated. Your learning evidence is unchanged.");
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSavingFoundationChoice(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="page-intro">
        <p className="eyebrow">Your A1 learning path</p>
        <h1>{tree.course?.title}</h1>
        <p className="text-muted-foreground">{tree.course?.cefr_levels?.title}</p>
        <p>Build useful skills one conversation at a time. Each unit moves from examples to supported practice and an independent task. Your evidence determines the next step; there are no weekly deadlines.</p>
      </div>
      {tree.modules.some((m) => m.week_number === 0) && (
        <section className="atelier-panel p-5 space-y-3" aria-label="Choose your starting point">
          <h2 className="text-lg">New to German?</h2>
          <p className="text-sm text-muted-foreground">Start with Unit 0, or try the basics diagnostic in Assessments. You can begin conversations in Unit 1 at any time; reciting the whole alphabet is never required.</p>
          <div className="flex flex-wrap gap-3">
            <Button variant="outline" onClick={() => router.push("/assessments")}>Check my basics</Button>
            {firstCoreLesson && <Button variant="outline" onClick={() => router.push(`/learn?lesson=${firstCoreLesson.id}`)}>Open Unit 1</Button>}
            <Button className="h-auto min-h-9 whitespace-normal" variant="ghost" disabled={savingFoundationChoice} onClick={changeFoundationChoice}>
              {tree.foundationsSkipped ? "Include basics in my plan" : "I know the basics: skip in future plans"}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">{tree.foundationsSkipped ? "Unit 0 is optional in your plan. You can still open any foundation lesson." : "Unit 0 is included in your plan."} Today&apos;s saved assignment stays available. Skipping does not award mastery.</p>
        </section>
      )}
      <div className="flex flex-wrap gap-3 text-sm atelier-panel bg-secondary/50 p-4" aria-label="Learning path status guide">
        <span className="flex gap-2 items-center"><Circle className="size-4" /> Not started</span>
        <span className="flex gap-2 items-center"><CircleDot className="size-4" /> In progress</span>
        <span className="flex gap-2 items-center"><CircleAlert className="size-4" /> Needs practice</span>
        <span className="flex gap-2 items-center"><CheckCircle2 className="size-4" /> Mastered</span>
        <span className="flex gap-2 items-center"><Sparkles className="size-4" /> Demonstrated elsewhere</span>
      </div>
      <div className="space-y-4">
        {tree.modules.map((m) => {
          const learningMap = tree.moduleSkills?.get(m.id);
          const publishedLessons = m.lessons.filter((l) => l.status === "published");
          const masteredCount = publishedLessons.filter((l) => {
            const s = getLessonDisplayStatus(l.progress, { alreadyCoveredElsewhere: l.alreadyCoveredElsewhere });
            return s === LESSON_DISPLAY_STATUS.MASTERED || s === LESSON_DISPLAY_STATUS.ALREADY_DEMONSTRATED;
          }).length;

          return (
            <Card key={m.id} className="border-l-4 border-l-terracotta/50 shadow-none">
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-base">
                    {/* Hosted-review finding (2026-12-23): this badge used to
                        show the module's render position (idx + 1), which
                        silently drifted out of step with its own title once
                        Unit 0 (week_number 0) was added -- Unit 0 itself read
                        "Unit 01" next to a title that says "Unit 0", and
                        every unit after it was off by one from its week
                        number. week_number is the actual intended ordinal
                        (0 for the foundations unit, 1-17 for the rest) and
                        modules are already ordered by it, so showing it
                        directly keeps the badge and the title in agreement. */}
                    <span className="atelier-index mr-2"><span className="sr-only">Unit </span>{String(m.week_number).padStart(2, "0")}</span>
                    {m.title}
                  </CardTitle>
                  {m.status === "planned" && <Badge variant="outline">Planned</Badge>}
                </div>
                {m.description && <CardDescription>{m.description}</CardDescription>}
                {publishedLessons.length > 0 && (
                  <div className="space-y-1 pt-1">
                    <Progress
                      value={(masteredCount / publishedLessons.length) * 100}
                      className="h-1.5"
                      aria-label={`${masteredCount} of ${publishedLessons.length} lessons mastered or demonstrated elsewhere`}
                    />
                    <p className="text-xs text-muted-foreground">
                      {masteredCount}/{publishedLessons.length} lessons mastered or demonstrated elsewhere
                    </p>
                  </div>
                )}
                {learningMap?.skills?.length > 0 && (
                  <p className="text-xs text-muted-foreground pt-1">
                    <span className="font-medium">You&apos;ll learn to:</span> {learningMap.skills.slice(0, 4).join(", ")}
                    {learningMap.skills.length > 4 && ` +${learningMap.skills.length - 4} more`}
                  </p>
                )}
                {learningMap?.prerequisites?.length > 0 && (
                  <p className="text-xs text-muted-foreground">
                    <span className="font-medium">Builds on:</span>{" "}
                    {learningMap.prerequisites.map((p, i) => (
                      <span key={p.title}>
                        {i > 0 && ", "}
                        {p.title}
                        {p.met && <CheckCircle2 className="inline size-3 ml-0.5 mb-0.5 text-primary" />}
                      </span>
                    ))}
                  </p>
                )}
              </CardHeader>
              {m.lessons.length > 0 && (
                <CardContent className="space-y-1">
                  {m.lessons.map((l) => (
                    <LessonRow key={l.id} lesson={l} isRecommended={l.id === tree.nextLessonId} />
                  ))}
                </CardContent>
              )}
            </Card>
          );
        })}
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
        <h1>Choose a course</h1>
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

const LESSON_ROW_ICON = {
  [LESSON_DISPLAY_STATUS.MASTERED]: { Icon: CheckCircle2, className: "text-primary" },
  [LESSON_DISPLAY_STATUS.ALREADY_DEMONSTRATED]: { Icon: Sparkles, className: "text-primary" },
  [LESSON_DISPLAY_STATUS.NEEDS_PRACTICE]: { Icon: CircleAlert, className: "text-amber-600" },
  [LESSON_DISPLAY_STATUS.IN_PROGRESS]: { Icon: CircleDot, className: "text-muted-foreground" },
  [LESSON_DISPLAY_STATUS.NOT_STARTED]: { Icon: Circle, className: "text-muted-foreground" },
};

function LessonRow({ lesson, isRecommended = false }) {
  const router = useRouter();
  // status alone ('completed') only means every required activity was
  // attempted -- it does not mean the learner passed. This confused the
  // two (the confirmed "53% still shows as completed" bug): the icon here
  // used to key off status directly, so a below-threshold lesson showed
  // the same primary-colored checkmark as a genuinely mastered one.
  //
  // alreadyCoveredElsewhere (Phase 4/8): a lesson this learner never
  // opened, flagged by the same competency-coverage check the planner
  // uses to decide what to skip, so it no longer reads as plain "not
  // started" when every competency it teaches is already demonstrated.
  const displayStatus = getLessonDisplayStatus(lesson.progress, {
    alreadyCoveredElsewhere: lesson.alreadyCoveredElsewhere,
  });
  const { Icon, className } = LESSON_ROW_ICON[displayStatus];
  const disabled = lesson.status !== "published";

  return (
    <button
      disabled={disabled}
      onClick={() => router.push(`/learn?lesson=${lesson.id}`)}
      className={`w-full flex items-start justify-between gap-3 rounded-md px-3 py-2.5 text-left hover:bg-accent disabled:opacity-50 disabled:hover:bg-transparent ${
        isRecommended ? "bg-accent/50 ring-1 ring-inset ring-primary/30" : ""
      }`}
    >
      <span className="flex items-start gap-2 text-sm min-w-0">
        <Icon className={`size-4 mt-0.5 shrink-0 ${className}`} />
        <span className="min-w-0">
          <span className="flex items-center gap-1.5 flex-wrap">
            {lesson.title}
            {lesson.is_optional && <Badge variant="outline" className="ml-2">Optional stretch</Badge>}
            {/* Understandable progression: rather than hard-locking future
                lessons (this app stays deliberately self-paced -- see
                lessonsAlreadyCoveredElsewhere's own doc comment in
                src/lib/planner.js), make the one lesson the planner would
                actually hand out next clearly legible, so "what should I
                do now" never requires guessing from a flat list. */}
            {isRecommended && (
              <Badge className="text-[10px]">Continue here</Badge>
            )}
          </span>
          {lesson.description && (
            <span className="block text-xs text-muted-foreground font-normal mt-0.5 line-clamp-1">
              {lesson.description}
            </span>
          )}
        </span>
      </span>
      <span className="flex items-center gap-2 text-xs text-muted-foreground shrink-0 whitespace-nowrap">
        {displayStatus === LESSON_DISPLAY_STATUS.MASTERED && (
          <Badge variant="outline" className="text-[10px]">Mastered</Badge>
        )}
        {displayStatus === LESSON_DISPLAY_STATUS.ALREADY_DEMONSTRATED && (
          <Badge variant="outline" className="text-[10px]">
            {LESSON_STATUS_LABEL[LESSON_DISPLAY_STATUS.ALREADY_DEMONSTRATED]}
          </Badge>
        )}
        {displayStatus === LESSON_DISPLAY_STATUS.NEEDS_PRACTICE && (
          <Badge variant="outline" className="text-[10px] text-amber-600 border-amber-600">
            {LESSON_STATUS_LABEL[LESSON_DISPLAY_STATUS.NEEDS_PRACTICE]}
          </Badge>
        )}
        {disabled ? "Coming soon" : `~${lesson.estimated_minutes} min`}
      </span>
    </button>
  );
}

function LessonDetail({ lessonId }) {
  const { user, profile } = useAuth();
  const showEnglish = profile?.preferred_explanation_language !== "de";
  const supabase = getSupabaseBrowserClient();
  const [index, setIndex] = useState(0);
  const [doneCount, setDoneCount] = useState(0);
  const [retrying, setRetrying] = useState(false);
  const [retryVersion, setRetryVersion] = useState(0);
  const [breakdown, setBreakdown] = useState(undefined);
  const [finishState, setFinishState] = useState("idle"); // idle | saving | error
  const [finishError, setFinishError] = useState(null);

  const { data: detail, error, reload } = useAsyncData(
    () => (user ? getLessonDetail(supabase, lessonId, user.id) : Promise.resolve(undefined)),
    [lessonId, user?.id]
  );
  const { data: nextLessonId } = useAsyncData(() => getNextLessonId(supabase, lessonId), [lessonId]);
  // Refetched on progress-status/retrying changes (not just user id) so a
  // fresh completion -- which may have just pushed a competency to
  // 'demonstrated' via this very attempt -- is reflected immediately when
  // LessonResults renders, not left showing stale coverage.
  const { data: alreadyCoveredIds } = useAsyncData(
    () => (user ? getAlreadyCoveredLessonIds(supabase, user.id) : Promise.resolve(new Set())),
    [user?.id, detail?.progress?.status, retrying]
  );

  const isCompleted = detail?.progress?.status === "completed" && !retrying;

  // Phase 3 pause/resume: skip ahead to the first exercise with no
  // recorded response yet, instead of always restarting at exercise 0,
  // which is what reopening a lesson did before this fix. The UI only
  // ever unlocks exercises in order, so counting leading exercises with a
  // previousResponse exactly reconstructs where the learner left off.
  // Derived at render time, not via an effect calling setState (which
  // would just cause an extra render pass for no benefit), and merged
  // with the session's own live progress via Math.max so it only ever
  // raises the starting point, never overrides forward progress already
  // made this session. A retry uses 0 instead, since previousResponse
  // still reflects the pre-retry attempt until the next reload.
  let resumeIndex = 0;
  if (!retrying) {
    for (const ex of detail?.exercises ?? []) {
      if (ex.previousResponse == null) break;
      resumeIndex += 1;
    }
  }
  const effectiveIndex = Math.max(index, resumeIndex);
  const effectiveDoneCount = Math.max(doneCount, resumeIndex);

  useEffect(() => {
    // Never reset a completed lesson back to in_progress just by opening
    // it again -- only mark in_progress while it genuinely isn't done yet.
    if (user && lessonId && detail && detail.progress?.status !== "completed") {
      markLessonInProgress(supabase, { userId: user.id, lessonId }).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, lessonId, detail?.progress?.status]);

  useEffect(() => {
    if (isCompleted && user && breakdown === undefined) {
      getLessonResults(supabase, user.id, lessonId)
        .then(setBreakdown)
        .catch(() => setBreakdown(null));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isCompleted, user?.id, lessonId]);

  // Serialize attempt, evidence and retention writes. Return each queued
  // promise to ExerciseRunner so feedback and advancement wait for all
  // writes, including newly queued vocabulary cards. Otherwise a learner
  // can see "Saved" and navigate to Practice before those cards exist.
  const completionQueueRef = useRef(Promise.resolve());

  const handleComplete = useCallback(
    async (exercise, result) => {
      const attempt = await recordAttempt(supabase, {
        userId: user.id,
        exerciseId: exercise.id,
        response: result.response,
        isCorrect: result.isCorrect,
        score: result.score,
        gradedBy: result.assessmentMethod,
      });

      const progressRows = await syncCompetencyEvidenceForAttempt(supabase, { exercise, attempt, result });
      await scheduleCompetencyReview(supabase, user.id, progressRows);
      await scheduleGrammarPatternReview(supabase, user.id, exercise);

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
    setFinishState("saving");
    setFinishError(null);
    try {
      // The server (complete_lesson()) recomputes the result from this
      // learner's own exercise_attempts -- nothing here asserts a status
      // or score. Only once that, and the results it's built from, have
      // actually been read back do we show a "completed" state at all.
      await completeLesson(supabase, lessonId);
      const freshBreakdown = await getLessonResults(supabase, user.id, lessonId);
      setBreakdown(freshBreakdown);
      await reload();
      setRetrying(false);
      setFinishState("idle");
    } catch (err) {
      setFinishState("error");
      setFinishError(err?.message || "Could not save your result. Please try again.");
    }
  }

  function retryLesson() {
    setRetrying(true);
    setBreakdown(undefined);
    setIndex(0);
    setDoneCount(0);
    setRetryVersion((v) => v + 1);
    // Don't let a write still draining from the just-finished attempt delay
    // the retry's own first exercise behind it for no reason -- each
    // attempt's writes are independent rows, never built on each other.
    completionQueueRef.current = Promise.resolve();
  }

  if (error) return <ErrorState message={`Could not load this lesson: ${error}`} onRetry={reload} />;
  if (detail === undefined) return <Skeleton className="h-64" />;
  if (!detail?.lesson) return <p>Lesson not found.</p>;

  const { lesson, exercises, resources, progress } = detail;

  if (isCompleted) {
    return (
      <LessonResults
        lesson={lesson}
        progress={progress}
        breakdown={breakdown}
        nextLessonId={nextLessonId}
        alreadyCoveredElsewhere={!!alreadyCoveredIds?.has(lessonId)}
        onRetry={retryLesson}
      />
    );
  }

  const allDone = exercises.length > 0 && effectiveDoneCount >= exercises.length;
  // Clamp to the last exercise once every one is done -- effectiveIndex
  // itself keeps counting past exercises.length (one past the last
  // exercise's own +1), which is correct for "how many are done" but
  // would be an out-of-bounds array index for "which one is current."
  const boundedIndex = Math.min(effectiveIndex, exercises.length - 1);
  const currentExercise = allDone ? null : exercises[boundedIndex];
  const stages = stagesPresentIn(exercises);
  const currentStageRank = currentExercise ? EXERCISE_STAGE_ORDER.indexOf(currentExercise.stage) : EXERCISE_STAGE_ORDER.length;
  // Found while testing this redesign against the existing E2E suite: an
  // exercise's own feedback (ExerciseFeedback, inside ExerciseRunner) lives
  // in that same component instance's local state, not in anything this
  // page tracks -- unmounting it the instant it's answered (which an
  // index-keyed "only render the current one" approach does, since the
  // next exercise then occupies that position) would make the feedback
  // disappear before it's ever visible. So every exercise *reached* so far
  // (answered or in progress) still renders its own full card, exactly
  // like before this redesign -- what changes is that an exercise not yet
  // reached is no longer pre-rendered (dimmed and inert) at all. For a
  // lesson with many exercises, that's most of the density reduction that
  // matters: at exercise 1 of 9, a learner now sees one card, not nine.

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Button variant="ghost" size="sm" asChild className="-ml-2">
        <a href="/learn"><ArrowLeft className="size-4" /> Back to curriculum</a>
      </Button>

      <div>
        <h1>{lesson.title}</h1>
        <p className="text-muted-foreground">{lesson.description}</p>
        <p className="mt-3 text-sm text-muted-foreground">About {lesson.estimated_minutes ?? 20} minutes · Answers save as you go. You can pause and return at any time.</p>
      </div>

      {/* Stage tracker: the lesson's own teach -> demonstrate ->
          guided_practice -> independent_practice -> assessment sequence
          (exercises.stage, 00021_lesson_pedagogy_stages.sql) has existed
          since that migration but was never actually shown to a learner --
          every exercise just appeared in one undifferentiated list. This
          is the first UI surface that makes "first you learn it, then you
          try it with help, then alone, then you're checked" visible. */}
      {stages.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5" aria-label="Lesson stages">
          {stages.map((s) => {
            const rank = EXERCISE_STAGE_ORDER.indexOf(s);
            const done = rank < currentStageRank;
            const active = rank === currentStageRank;
            return (
              <span
                key={s}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs ${
                  active
                    ? "border-primary bg-primary text-primary-foreground font-medium"
                    : done
                      ? "border-primary/40 text-primary"
                      : "border-border text-muted-foreground"
                }`}
              >
                {done && <CheckCircle2 className="size-3" />}
                {EXERCISE_STAGE_SHORT_LABEL[s] ?? s}
              </span>
            );
          })}
        </div>
      )}

      <div className="space-y-1.5">
        <Progress
          value={exercises.length > 0 ? (Math.min(effectiveDoneCount, exercises.length) / exercises.length) * 100 : 0}
          aria-label={`${Math.min(effectiveDoneCount, exercises.length)} of ${exercises.length} activities completed`}
        />
        <p className="text-xs text-muted-foreground">
          {Math.min(effectiveDoneCount, exercises.length)} of {exercises.length} activities
        </p>
      </div>

      <div className="space-y-6">
        {exercises.map((ex, i) => {
          if (!allDone && i > boundedIndex) return null; // not reached yet -- don't pre-render it at all
          const isCurrent = !allDone && i === boundedIndex;
          const showStageLabel = stages.length > 1 && (i === 0 || exercises[i - 1].stage !== ex.stage);
          return (
            <div key={`${ex.id}-${retryVersion}`} className="space-y-2">
              {showStageLabel && (
                <p className="text-sm font-medium text-muted-foreground">
                  {EXERCISE_STAGE_LABEL[ex.stage] ?? ex.stage}
                </p>
              )}
              <Card>
                <CardContent className="pt-6">
                  <ExerciseRunner
                    exercise={ex}
                    showEnglish={showEnglish}
                    previousResponse={retrying ? null : ex.previousResponse}
                    onChooseRole={(role) => chooseInformationGapRole(supabase, ex.id, role)}
                    onComplete={
                      isCurrent
                        ? (result) => {
                            // .catch(() => {}) before chaining on: one exercise's
                            // handleComplete throwing (a transient network error)
                            // must not poison the queue and silently skip every
                            // later exercise's own writes too.
                            completionQueueRef.current = completionQueueRef.current
                              .catch(() => {})
                              .then(() => handleComplete(ex, result));
                            return completionQueueRef.current.then(() => {
                              setIndex((idx) => Math.max(idx, i + 1));
                            });
                          }
                        : () => {}
                    }
                  />
                </CardContent>
              </Card>
            </div>
          );
        })}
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

      {allDone && finishState === "error" && (
        <ErrorState message={finishError} onRetry={finishLesson} />
      )}

      {allDone && finishState !== "error" && (
        <Button size="lg" className="w-full" disabled={finishState === "saving"} onClick={finishLesson}>
          {finishState === "saving" ? "Saving your result..." : "Finish lesson"}
        </Button>
      )}
    </div>
  );
}

function LessonResults({ lesson, progress, breakdown, nextLessonId, alreadyCoveredElsewhere, onRetry }) {
  // Phase 4: is_mastered alone used to be the only way past this gate --
  // real required progression, not just a display label, since "Next
  // lesson" was never offered otherwise. A learner who scored below this
  // lesson's own threshold but has already genuinely demonstrated every
  // competency it teaches (independent evidence elsewhere, or -- just as
  // validly -- two independently-graded exercises within this lesson
  // itself; see lessonsAlreadyCoveredElsewhere()'s doc comment in
  // src/lib/planner.js for why "elsewhere" doesn't mean "a different
  // lesson" specifically) is no longer forced to re-grind this lesson's
  // exact exercise set before moving on. Mastery display itself is kept
  // distinct from this (see displayStatus below): this never claims the
  // learner passed exercises they didn't.
  const displayStatus = getLessonDisplayStatus(progress, { alreadyCoveredElsewhere });
  const passed =
    displayStatus === LESSON_DISPLAY_STATUS.MASTERED || displayStatus === LESSON_DISPLAY_STATUS.ALREADY_DEMONSTRATED;
  const pct = progress?.score != null ? Math.round(progress.score) : null;
  // Display the actual configured per-lesson threshold everywhere, never
  // a hardcoded "80%" -- lessons.mastery_threshold is configurable
  // per-lesson for future curriculum needs (see docs/CURRICULUM.md).
  const thresholdPct = Math.round(Number(lesson?.mastery_threshold ?? 0.8) * 100);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Button variant="ghost" size="sm" asChild className="-ml-2">
        <a href="/learn"><ArrowLeft className="size-4" /> Back to curriculum</a>
      </Button>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>{lesson.title}</CardTitle>
            <Badge variant={passed ? "default" : "secondary"}>
              {displayStatus === LESSON_DISPLAY_STATUS.ALREADY_DEMONSTRATED
                ? LESSON_STATUS_LABEL[LESSON_DISPLAY_STATUS.ALREADY_DEMONSTRATED]
                : passed
                  ? "Mastered"
                  : "Not yet mastered"}
            </Badge>
          </div>
          <CardDescription>
            {pct != null ? `Objective score: ${pct}%` : "No auto-graded exercises in this lesson."}
            {" "}&middot; {progress?.required_completed ?? 0}/{progress?.required_total ?? 0} activities completed
            {pct != null && <> &middot; passing threshold {thresholdPct}%</>}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {breakdown === undefined && <Skeleton className="h-24" />}
          {breakdown === null && <p className="text-sm text-muted-foreground">Could not load the detailed breakdown.</p>}
          {breakdown && (
            <>
              {breakdown.skillBreakdown.length > 0 && (
                <div>
                  <p className="text-sm font-medium mb-2">Skill breakdown</p>
                  <div className="space-y-1">
                    {breakdown.skillBreakdown.map((s) => (
                      <div key={s.skill} className="flex items-center justify-between text-sm">
                        <span className="capitalize">{s.skill}</span>
                        <span className="text-muted-foreground">
                          {s.total > 0 ? Math.round((s.earned / s.total) * 100) : 0}%
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {(breakdown.writing || breakdown.speaking) && (
                <div>
                  <p className="text-sm font-medium mb-2">Speaking & writing (self/partner-assessed, not counted toward mastery %)</p>
                  <div className="space-y-1 text-sm text-muted-foreground">
                    {breakdown.writing && <p>Writing: {breakdown.writing.done}/{breakdown.writing.total} completed</p>}
                    {breakdown.speaking && <p>Speaking: {breakdown.speaking.done}/{breakdown.speaking.total} completed</p>}
                  </div>
                </div>
              )}
              {breakdown.mistakes.length > 0 && (
                <div>
                  <p className="text-sm font-medium mb-2">Mistakes to review</p>
                  <ul className="space-y-1 text-sm text-muted-foreground list-disc pl-5">
                    {breakdown.mistakes.map((m) => <li key={m.id}>{m.description}</li>)}
                  </ul>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {displayStatus === LESSON_DISPLAY_STATUS.ALREADY_DEMONSTRATED && (
        <p className="text-sm text-muted-foreground">
          You scored below this lesson&apos;s own threshold, but you&apos;ve already independently
          demonstrated everything it teaches. You can move on, or retry this lesson&apos;s own
          exercises for more practice -- your choice either way.
        </p>
      )}

      {displayStatus === LESSON_DISPLAY_STATUS.NEEDS_PRACTICE && (
        <p className="text-sm text-muted-foreground">
          Retry this lesson to reach the {thresholdPct}% mastery threshold before moving on -- retrying is
          unlimited and your writing/speaking work is kept.
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {/* Required sequential progression stays locked until mastery --
            but "mastery" here means either is_mastered on this lesson
            itself, or the competency-coverage check (Phase 4) finding
            every competency this lesson teaches already genuinely
            demonstrated. A learner who has neither still leads with
            Retry; Next lesson isn't offered to them at all. */}
        <Button variant={passed ? "outline" : "default"} onClick={onRetry}>Retry lesson</Button>
        <Button variant="outline" asChild>
          <a href="/progress">Review mistakes</a>
        </Button>
        {passed && nextLessonId && (
          <Button asChild><a href={`/learn?lesson=${nextLessonId}`}>Next lesson</a></Button>
        )}
        {passed && !nextLessonId && (
          <Button asChild><a href="/dashboard">Back to dashboard</a></Button>
        )}
        {!passed && (
          <Button variant="outline" asChild><a href="/dashboard">Back to dashboard</a></Button>
        )}
      </div>
    </div>
  );
}
