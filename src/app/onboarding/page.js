"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/providers/auth-provider";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { onboardingSchema, CEFR_LEVELS, EXPLANATION_LANGUAGES } from "@/lib/validation/schemas";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { Logo } from "@/components/brand/logo";

const DAYS = [
  { value: 0, label: "Sun" },
  { value: 1, label: "Mon" },
  { value: 2, label: "Tue" },
  { value: 3, label: "Wed" },
  { value: 4, label: "Thu" },
  { value: 5, label: "Fri" },
  { value: 6, label: "Sat" },
];

// Common reasons learners say they're here, as quick-select chips instead
// of an empty free-text box -- the single biggest source of a blank
// "learning goals" field in practice (most people, especially a true
// beginner who hasn't thought about it yet, skip an open text prompt).
// "Other" still exists for anything these don't cover.
const GOAL_OPTIONS = [
  "Travel to a German-speaking country",
  "Talk with family or friends",
  "Work or study in Germany",
  "Pass an exam",
  "Just for fun",
];

const MINUTE_OPTIONS = [15, 30, 45, 60];

const TARGET_LEVEL_OPTIONS = CEFR_LEVELS.filter((l) => l !== "A1");

function getTimezoneOptions() {
  try {
    return Intl.supportedValuesOf("timeZone");
  } catch {
    return ["Asia/Dhaka", "Europe/Berlin", "UTC"];
  }
}

const STEPS = ["About you", "Your goal", "Your schedule", "Finishing touches"];

/**
 * Redesigned as a short wizard, not one long settings-style form (learner-
 * experience redesign priority 4: "an understandable starting experience
 * for complete beginners"). The single-page version asked a brand-new
 * learner to make eight decisions at once, several in terms a true
 * beginner has no way to evaluate yet ("target level: B1?" before they've
 * seen a single lesson) -- and included one field, start date, that
 * nothing downstream ever reads back (see the comment on onboardingSchema
 * in src/lib/validation/schemas.js). Every field still writes to the same
 * columns as before; only the sequencing, defaults and a few field types
 * changed. All of `form` is one piece of state carried across steps, so
 * going back and forth never loses an earlier answer, and the final
 * submit still validates the whole thing at once, same as before.
 */
export default function OnboardingPage() {
  const { session, loading, refreshProfile } = useAuth();
  const router = useRouter();
  const supabase = getSupabaseBrowserClient();
  const timezones = useMemo(() => getTimezoneOptions(), []);

  const [step, setStep] = useState(0);
  const [form, setForm] = useState({
    displayName: "",
    currentLevel: "A1",
    targetLevel: "B1",
    learningGoals: [],
    customGoal: "",
    availableMinutesPerDay: 30,
    preferredStudyDays: [0, 2, 4, 5],
    preferredExplanationLanguage: "en",
    timezone: "Asia/Dhaka",
  });
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [syncedUserId, setSyncedUserId] = useState(null);
  // Signup already asked for a display name (handle_new_user() copies it
  // into profiles.display_name immediately), so re-showing the same input
  // here by default just makes a brand-new learner answer the same
  // question twice. Confirm it instead and only open the input if they
  // say it's wrong.
  const [editingName, setEditingName] = useState(false);

  useEffect(() => {
    if (!loading && !session) router.replace("/login");
  }, [loading, session, router]);

  // Adjust state when a prop changes, computed during render rather than
  // in an effect, per https://react.dev/learn/you-might-not-need-an-effect
  if (session?.user && session.user.id !== syncedUserId) {
    setSyncedUserId(session.user.id);
    const guess = Intl.DateTimeFormat().resolvedOptions().timeZone;
    setForm((f) => ({
      ...f,
      displayName: session.user.user_metadata?.display_name ?? "",
      timezone: guess || f.timezone,
    }));
  }

  function toggleDay(day) {
    setForm((f) => ({
      ...f,
      preferredStudyDays: f.preferredStudyDays.includes(day)
        ? f.preferredStudyDays.filter((d) => d !== day)
        : [...f.preferredStudyDays, day].sort(),
    }));
  }

  function toggleGoal(goal) {
    setForm((f) => ({
      ...f,
      learningGoals: f.learningGoals.includes(goal)
        ? f.learningGoals.filter((g) => g !== goal)
        : [...f.learningGoals, goal],
    }));
  }

  const hasPriorExperience = form.currentLevel !== "A1";

  async function handleSubmit(e) {
    e.preventDefault();

    const goals = [...form.learningGoals, ...(form.customGoal.trim() ? [form.customGoal.trim()] : [])];

    const result = onboardingSchema.safeParse({ ...form, learningGoals: goals });
    if (!result.success) {
      const fieldErrors = {};
      for (const issue of result.error.issues) fieldErrors[issue.path[0]] = issue.message;
      setErrors(fieldErrors);
      // A validation problem can only come from the schedule step
      // (preferredStudyDays, the one field with a real constraint left) --
      // send the learner back to where they can actually fix it, instead
      // of leaving them on step 4 looking at fields that are all fine.
      setStep(2);
      return;
    }
    setErrors({});
    setSubmitting(true);

    const userId = session.user.id;
    const data = result.data;

    const [{ error: profileError }, { error: prefError }] = await Promise.all([
      supabase
        .from("profiles")
        .update({
          display_name: data.displayName,
          timezone: data.timezone,
          preferred_explanation_language: data.preferredExplanationLanguage,
        })
        .eq("id", userId),
      supabase
        .from("learner_preferences")
        .update({
          current_level_code: data.currentLevel,
          target_level_code: data.targetLevel,
          learning_goals: data.learningGoals,
          available_minutes_per_day: data.availableMinutesPerDay,
          preferred_study_days: data.preferredStudyDays,
          onboarding_completed_at: new Date().toISOString(),
        })
        .eq("user_id", userId),
    ]);

    if (profileError || prefError) {
      toast.error(profileError?.message || prefError?.message || "Could not save your preferences.");
      setSubmitting(false);
      return;
    }

    // Auto-enroll in the published course matching the chosen level --
    // falling back to the lowest-level published course available at all
    // if there isn't one (found via this redesign's own new wizard test:
    // only A1 exists today, so every learner who honestly picked "I know
    // some German" and a level above A1 landed on an empty "no course"
    // dashboard instead of actually starting). Mastery-gating means
    // starting below your real level costs little time either way.
    const { data: level } = await supabase
      .from("cefr_levels")
      .select("id")
      .eq("code", data.currentLevel)
      .maybeSingle();
    let course = null;
    if (level) {
      const { data: matchedCourse } = await supabase
        .from("courses")
        .select("id")
        .eq("cefr_level_id", level.id)
        .eq("status", "published")
        .limit(1)
        .maybeSingle();
      course = matchedCourse;
    }
    if (!course) {
      const { data: fallbackCourse } = await supabase
        .from("courses")
        .select("id")
        .eq("status", "published")
        .order("sort_order", { ascending: true })
        .limit(1)
        .maybeSingle();
      course = fallbackCourse;
    }
    if (course) {
      await supabase
        .from("enrollments")
        .upsert({ user_id: userId, course_id: course.id }, { onConflict: "user_id,course_id" });
    }

    await refreshProfile();
    setSubmitting(false);
    toast.success("You're all set!");
    router.push("/dashboard");
  }

  if (loading || !session) return null;

  const isLastStep = step === STEPS.length - 1;

  return (
    <main className="min-h-dvh bg-secondary/30">
      <div className="mx-auto max-w-2xl px-4 py-8">
        <div className="page-intro mb-3 flex items-start justify-between gap-4">
          <div>
            <p className="eyebrow">Let&apos;s set up your plan</p>
            <h1>Welcome to DeutschTogether</h1>
            <p>A few quick questions to build your plan. You can change any of this later in Settings.</p>
          </div>
          <Logo withWordmark={false} className="hidden sm:flex shrink-0 mt-1" />
        </div>
        <div className="mb-6 space-y-1.5">
        <Progress value={((step + 1) / STEPS.length) * 100} aria-label={`Step ${step + 1} of ${STEPS.length}: ${STEPS[step]}`} />
        <p className="text-xs text-muted-foreground">
          Step {step + 1} of {STEPS.length}: {STEPS[step]}
        </p>
      </div>

      <form onSubmit={handleSubmit}>
        {step === 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">About you</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-2">
                {form.displayName.trim() && !editingName ? (
                  <div className="flex items-center justify-between gap-3 rounded-md border px-4 py-3 bg-accent/40">
                    <p className="text-sm">
                      We&apos;ll call you <span className="font-medium">{form.displayName}</span>.
                    </p>
                    <button
                      type="button"
                      className="text-xs underline text-muted-foreground shrink-0"
                      onClick={() => setEditingName(true)}
                    >
                      Not right?
                    </button>
                  </div>
                ) : (
                  <>
                    <Label htmlFor="displayName">What should we call you?</Label>
                    <Input
                      id="displayName"
                      autoFocus={editingName}
                      value={form.displayName}
                      onChange={(e) => setForm((f) => ({ ...f, displayName: e.target.value }))}
                    />
                  </>
                )}
                {errors.displayName && <p className="text-sm text-destructive">{errors.displayName}</p>}
              </div>
              <div className="space-y-2">
                <Label>Have you studied German before?</Label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    aria-pressed={!hasPriorExperience}
                    onClick={() => setForm((f) => ({ ...f, currentLevel: "A1" }))}
                    className={`rounded-md border px-4 py-3 text-left text-sm transition-colors ${
                      !hasPriorExperience ? "border-primary bg-accent" : "hover:bg-accent/50"
                    }`}
                  >
                    <span className="font-medium block">No, I&apos;m a complete beginner</span>
                    <span className="text-muted-foreground text-xs">We&apos;ll start from the very basics.</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={hasPriorExperience}
                    onClick={() => setForm((f) => ({ ...f, currentLevel: hasPriorExperience ? f.currentLevel : "A2" }))}
                    className={`rounded-md border px-4 py-3 text-left text-sm transition-colors ${
                      hasPriorExperience ? "border-primary bg-accent" : "hover:bg-accent/50"
                    }`}
                  >
                    <span className="font-medium block">Yes, I know some German</span>
                    <span className="text-muted-foreground text-xs">We&apos;ll ask which level fits you.</span>
                  </button>
                </div>
                {hasPriorExperience && (
                  <div className="pt-1">
                    <Label htmlFor="onboarding-current-level" className="text-xs text-muted-foreground">
                      Which level is closest to where you are now?
                    </Label>
                    <Select value={form.currentLevel} onValueChange={(v) => setForm((f) => ({ ...f, currentLevel: v }))}>
                      <SelectTrigger id="onboarding-current-level" className="mt-1"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {CEFR_LEVELS.filter((l) => l !== "A1").map((l) => (
                          <SelectItem key={l} value={l}>{l}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground mt-1">
                      We only have a complete course for A1 so far -- you&apos;ll start there either way,
                      and since lessons are mastery-gated, you&apos;ll move quickly through anything
                      you already know.
                    </p>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        {step === 1 && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Your goal</CardTitle>
              <CardDescription>Optional, but it helps us understand what matters to you.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-2">
                <Label>What brings you to German? (pick any that fit)</Label>
                <div className="flex flex-wrap gap-2">
                  {GOAL_OPTIONS.map((goal) => (
                    <button
                      key={goal}
                      type="button"
                      aria-pressed={form.learningGoals.includes(goal)}
                      onClick={() => toggleGoal(goal)}
                      className={`rounded-full border px-3 py-1.5 text-sm transition-colors ${
                        form.learningGoals.includes(goal) ? "border-primary bg-primary text-primary-foreground" : "hover:bg-accent"
                      }`}
                    >
                      {goal}
                    </button>
                  ))}
                </div>
                <Input
                  placeholder="Something else? Add it here (optional)"
                  value={form.customGoal}
                  onChange={(e) => setForm((f) => ({ ...f, customGoal: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label>What level would you like to reach?</Label>
                <div className="flex gap-2">
                  {TARGET_LEVEL_OPTIONS.map((l) => (
                    <button
                      key={l}
                      type="button"
                      aria-pressed={form.targetLevel === l}
                      onClick={() => setForm((f) => ({ ...f, targetLevel: l }))}
                      className={`flex-1 rounded-md border px-3 py-2 text-sm font-medium transition-colors ${
                        form.targetLevel === l ? "border-primary bg-accent" : "hover:bg-accent/50"
                      }`}
                    >
                      {l}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">
                  Not sure? B1 (conversational everyday German) is a common first target -- you can change this anytime.
                </p>
              </div>
            </CardContent>
          </Card>
        )}

        {step === 2 && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Your study schedule</CardTitle>
              <CardDescription>This just sets a starting point -- your own pace is what actually matters.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-2">
                <Label>How much time can you study most days?</Label>
                <div className="flex flex-wrap gap-2">
                  {MINUTE_OPTIONS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={form.availableMinutesPerDay === m}
                      onClick={() => setForm((f) => ({ ...f, availableMinutesPerDay: m }))}
                      className={`rounded-md border px-4 py-2 text-sm font-medium transition-colors ${
                        form.availableMinutesPerDay === m ? "border-primary bg-accent" : "hover:bg-accent/50"
                      }`}
                    >
                      ~{m} min
                    </button>
                  ))}
                </div>
                {errors.availableMinutesPerDay && (
                  <p className="text-sm text-destructive">{errors.availableMinutesPerDay}</p>
                )}
              </div>
              <div className="space-y-2">
                <Label>Which days work best?</Label>
                <div className="flex flex-wrap gap-3">
                  {DAYS.map((d) => (
                    <label key={d.value} className="flex items-center gap-2 text-sm">
                      <Checkbox
                        checked={form.preferredStudyDays.includes(d.value)}
                        onCheckedChange={() => toggleDay(d.value)}
                      />
                      {d.label}
                    </label>
                  ))}
                </div>
                {errors.preferredStudyDays && <p className="text-sm text-destructive">{errors.preferredStudyDays}</p>}
                <p className="text-xs text-muted-foreground">
                  Sun, Tue, Thu and Fri are pre-selected for the initial study group&apos;s 12:00 AM
                  (Bangladesh time) partner sessions. Edit freely.
                </p>
              </div>
            </CardContent>
          </Card>
        )}

        {step === 3 && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Finishing touches</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-2">
                <Label>Which language should we explain things in?</Label>
                <div className="flex gap-2">
                  {EXPLANATION_LANGUAGES.map((l) => (
                    <button
                      key={l}
                      type="button"
                      aria-pressed={form.preferredExplanationLanguage === l}
                      onClick={() => setForm((f) => ({ ...f, preferredExplanationLanguage: l }))}
                      className={`flex-1 rounded-md border px-3 py-2 text-sm font-medium transition-colors ${
                        form.preferredExplanationLanguage === l ? "border-primary bg-accent" : "hover:bg-accent/50"
                      }`}
                    >
                      {{ en: "English", de: "Deutsch" }[l]}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">
                  This only affects instructions and explanations -- German lessons are always in German.
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="onboarding-timezone">Timezone</Label>
                <p className="text-xs text-muted-foreground">We detected this automatically -- change it if it&apos;s wrong.</p>
                {/* A plain native <select>, not the Radix Select used elsewhere on
                    this page -- Intl.supportedValuesOf("timeZone") returns 400+
                    entries, and mounting that many custom SelectItem/portal nodes
                    measurably blocked the main thread on this step's first render
                    (worse on low-end mobile, the exact surface priority 7 of this
                    redesign cares about). A native <select> handles hundreds of
                    options natively and for a list this long is also the more
                    familiar mobile picker pattern. */}
                <select
                  id="onboarding-timezone"
                  value={form.timezone}
                  onChange={(e) => setForm((f) => ({ ...f, timezone: e.target.value }))}
                  className="h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30"
                >
                  {timezones.map((tz) => (
                    <option key={tz} value={tz}>{tz}</option>
                  ))}
                </select>
              </div>
            </CardContent>
          </Card>
        )}

        <div className="flex items-center justify-between mt-6">
          <Button
            type="button"
            variant="ghost"
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            disabled={step === 0}
          >
            <ArrowLeft className="size-4" /> Back
          </Button>
          {isLastStep ? (
            <Button key="submit" type="submit" size="lg" disabled={submitting}>
              {submitting ? "Saving..." : "Start learning"}
            </Button>
          ) : (
            <Button key="next" type="button" size="lg" onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}>
              Next <ArrowRight className="size-4" />
            </Button>
          )}
        </div>
      </form>
      </div>
    </main>
  );
}
