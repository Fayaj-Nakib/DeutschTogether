"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/providers/auth-provider";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { onboardingSchema, CEFR_LEVELS, EXPLANATION_LANGUAGES } from "@/lib/validation/schemas";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { toast } from "sonner";

const DAYS = [
  { value: 0, label: "Sun" },
  { value: 1, label: "Mon" },
  { value: 2, label: "Tue" },
  { value: 3, label: "Wed" },
  { value: 4, label: "Thu" },
  { value: 5, label: "Fri" },
  { value: 6, label: "Sat" },
];

function getTimezoneOptions() {
  try {
    return Intl.supportedValuesOf("timeZone");
  } catch {
    return ["Asia/Dhaka", "Europe/Berlin", "UTC"];
  }
}

export default function OnboardingPage() {
  const { session, loading, refreshProfile } = useAuth();
  const router = useRouter();
  const supabase = getSupabaseBrowserClient();
  const timezones = useMemo(() => getTimezoneOptions(), []);

  const [form, setForm] = useState({
    displayName: "",
    currentLevel: "A1",
    targetLevel: "B1",
    learningGoalsText: "",
    availableMinutesPerDay: 30,
    preferredStudyDays: [0, 2, 4, 5],
    preferredExplanationLanguage: "en",
    timezone: "Asia/Dhaka",
    startDate: new Date().toISOString().slice(0, 10),
  });
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [syncedUserId, setSyncedUserId] = useState(null);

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

  async function handleSubmit(e) {
    e.preventDefault();

    const goals = form.learningGoalsText
      .split(",")
      .map((g) => g.trim())
      .filter(Boolean);

    const result = onboardingSchema.safeParse({ ...form, learningGoals: goals });
    if (!result.success) {
      const fieldErrors = {};
      for (const issue of result.error.issues) fieldErrors[issue.path[0]] = issue.message;
      setErrors(fieldErrors);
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
          start_date: data.startDate,
          onboarding_completed_at: new Date().toISOString(),
        })
        .eq("user_id", userId),
    ]);

    if (profileError || prefError) {
      toast.error(profileError?.message || prefError?.message || "Could not save your preferences.");
      setSubmitting(false);
      return;
    }

    // Auto-enroll in the published A1 course matching the chosen level.
    const { data: level } = await supabase
      .from("cefr_levels")
      .select("id")
      .eq("code", data.currentLevel)
      .maybeSingle();
    if (level) {
      const { data: course } = await supabase
        .from("courses")
        .select("id")
        .eq("cefr_level_id", level.id)
        .eq("status", "published")
        .limit(1)
        .maybeSingle();
      if (course) {
        await supabase
          .from("enrollments")
          .upsert({ user_id: userId, course_id: course.id }, { onConflict: "user_id,course_id" });
      }
    }

    await refreshProfile();
    setSubmitting(false);
    toast.success("You're all set!");
    router.push("/dashboard");
  }

  if (loading || !session) return null;

  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <h1 className="text-2xl font-bold mb-1">Set up your learning profile</h1>
      <p className="text-muted-foreground mb-6">
        This helps us build your daily plan. You can change all of this later in Settings.
      </p>
      <form onSubmit={handleSubmit} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">About you</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="displayName">Display name</Label>
              <Input
                id="displayName"
                value={form.displayName}
                onChange={(e) => setForm((f) => ({ ...f, displayName: e.target.value }))}
              />
              {errors.displayName && <p className="text-sm text-destructive">{errors.displayName}</p>}
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="onboarding-current-level">Current level</Label>
                <Select value={form.currentLevel} onValueChange={(v) => setForm((f) => ({ ...f, currentLevel: v }))}>
                  <SelectTrigger id="onboarding-current-level"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {CEFR_LEVELS.map((l) => (
                      <SelectItem key={l} value={l}>{l}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="onboarding-target-level">Target level</Label>
                <Select value={form.targetLevel} onValueChange={(v) => setForm((f) => ({ ...f, targetLevel: v }))}>
                  <SelectTrigger id="onboarding-target-level"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {CEFR_LEVELS.map((l) => (
                      <SelectItem key={l} value={l}>{l}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="goals">Learning goals (comma-separated)</Label>
              <Textarea
                id="goals"
                placeholder="e.g. Pass A1 exam, Speak confidently with classmates, Travel to Germany"
                value={form.learningGoalsText}
                onChange={(e) => setForm((f) => ({ ...f, learningGoalsText: e.target.value }))}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="onboarding-explanation-lang">Preferred explanation language</Label>
              <Select
                value={form.preferredExplanationLanguage}
                onValueChange={(v) => setForm((f) => ({ ...f, preferredExplanationLanguage: v }))}
              >
                <SelectTrigger id="onboarding-explanation-lang"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {EXPLANATION_LANGUAGES.map((l) => (
                    <SelectItem key={l} value={l}>
                      {{ en: "English", de: "Deutsch" }[l]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Your study schedule</CardTitle>
            <CardDescription>Suggested session length is 15-45 minutes a day.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="minutes">Minutes available per day</Label>
              <Input
                id="minutes"
                type="number"
                min={5}
                max={240}
                value={form.availableMinutesPerDay}
                onChange={(e) => setForm((f) => ({ ...f, availableMinutesPerDay: Number(e.target.value) }))}
              />
              {errors.availableMinutesPerDay && (
                <p className="text-sm text-destructive">{errors.availableMinutesPerDay}</p>
              )}
            </div>
            <div className="space-y-2">
              <Label>Preferred study days</Label>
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
            <div className="space-y-2">
              <Label htmlFor="onboarding-timezone">Timezone (IANA)</Label>
              <Select value={form.timezone} onValueChange={(v) => setForm((f) => ({ ...f, timezone: v }))}>
                <SelectTrigger id="onboarding-timezone"><SelectValue /></SelectTrigger>
                <SelectContent className="max-h-72">
                  {timezones.map((tz) => (
                    <SelectItem key={tz} value={tz}>{tz}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="startDate">Start date</Label>
              <Input
                id="startDate"
                type="date"
                value={form.startDate}
                onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))}
              />
            </div>
          </CardContent>
        </Card>

        <Button type="submit" className="w-full" size="lg" disabled={submitting}>
          {submitting ? "Saving..." : "Start learning"}
        </Button>
      </form>
    </div>
  );
}
