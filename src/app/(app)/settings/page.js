"use client";

import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/components/providers/auth-provider";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { profileSettingsSchema, preferencesSchema, changePasswordSchema, changeEmailSchema, CEFR_LEVELS, EXPLANATION_LANGUAGES } from "@/lib/validation/schemas";
import { exportUserData, downloadJson, deleteAccount } from "@/lib/queries/account";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { toast } from "sonner";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function SettingsPage() {
  const { user, profile, refreshProfile, signOut } = useAuth();
  const supabase = getSupabaseBrowserClient();

  const [profileForm, setProfileForm] = useState({ displayName: "", bio: "", timezone: "", preferredExplanationLanguage: "en" });
  const [syncedProfileId, setSyncedProfileId] = useState(null);
  const [prefsForm, setPrefsForm] = useState(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [passwordForm, setPasswordForm] = useState({ currentPassword: "", newPassword: "", confirmNewPassword: "" });
  const [passwordErrors, setPasswordErrors] = useState({});
  const [changingPassword, setChangingPassword] = useState(false);
  const [emailForm, setEmailForm] = useState({ newEmail: "", currentPassword: "" });
  const [emailErrors, setEmailErrors] = useState({});
  const [changingEmail, setChangingEmail] = useState(false);
  // Confirmed by E2E testing against the real local stack (2026-12-21):
  // changing the email always requires clicking a confirmation link sent
  // to the new address -- supabase/config.toml's enable_confirmations
  // governs signup confirmation only, not email changes, so local dev
  // behaves the same as the hosted project here. auth.updateUser()
  // still returns success right away either way, before the link is
  // clicked, so compare the email actually on the session afterward to
  // tell what really happened -- this branch below is kept only as a
  // defensive fallback for a project config that does skip confirmation.
  const [emailChangePending, setEmailChangePending] = useState(false);
  const timezones = useMemo(() => {
    try {
      return Intl.supportedValuesOf("timeZone");
    } catch {
      return ["Asia/Dhaka", "Europe/Berlin", "UTC"];
    }
  }, []);

  // Adjust state when a prop changes, computed during render rather than
  // in an effect, per https://react.dev/learn/you-might-not-need-an-effect
  // -- avoids an extra render pass each time the profile loads/changes.
  if (profile && profile.id !== syncedProfileId) {
    setSyncedProfileId(profile.id);
    setProfileForm({
      displayName: profile.display_name ?? "",
      bio: profile.bio ?? "",
      timezone: profile.timezone ?? "UTC",
      preferredExplanationLanguage: profile.preferred_explanation_language ?? "en",
    });
  }

  useEffect(() => {
    if (!user) return;
    supabase
      .from("learner_preferences")
      .select("*")
      .eq("user_id", user.id)
      .single()
      .then(({ data, error }) => {
        if (error) {
          toast.error(`Could not load your learning preferences: ${error.message}`);
          return;
        }
        if (data) {
          setPrefsForm({
            currentLevel: data.current_level_code,
            targetLevel: data.target_level_code,
            learningGoals: data.learning_goals ?? [],
            availableMinutesPerDay: data.available_minutes_per_day,
            preferredStudyDays: data.preferred_study_days ?? [],
          });
        }
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  async function saveProfile(e) {
    e.preventDefault();
    const result = profileSettingsSchema.safeParse(profileForm);
    if (!result.success) {
      toast.error(result.error.issues[0].message);
      return;
    }
    const { error } = await supabase
      .from("profiles")
      .update({
        display_name: result.data.displayName,
        bio: result.data.bio || null,
        timezone: result.data.timezone,
        preferred_explanation_language: result.data.preferredExplanationLanguage,
      })
      .eq("id", user.id);
    if (error) toast.error(error.message);
    else {
      toast.success("Profile updated");
      refreshProfile();
    }
  }

  function toggleDay(day) {
    setPrefsForm((f) => ({
      ...f,
      preferredStudyDays: f.preferredStudyDays.includes(day)
        ? f.preferredStudyDays.filter((d) => d !== day)
        : [...f.preferredStudyDays, day].sort(),
    }));
  }

  async function savePrefs(e) {
    e.preventDefault();
    const result = preferencesSchema.safeParse(prefsForm);
    if (!result.success) {
      toast.error(result.error.issues[0].message);
      return;
    }
    const { error } = await supabase
      .from("learner_preferences")
      .update({
        current_level_code: result.data.currentLevel,
        target_level_code: result.data.targetLevel,
        learning_goals: result.data.learningGoals,
        available_minutes_per_day: result.data.availableMinutesPerDay,
        preferred_study_days: result.data.preferredStudyDays,
      })
      .eq("user_id", user.id);
    if (error) toast.error(error.message);
    else toast.success("Preferences updated");
  }

  async function handleChangePassword(e) {
    e.preventDefault();
    const result = changePasswordSchema.safeParse(passwordForm);
    if (!result.success) {
      const fieldErrors = {};
      for (const issue of result.error.issues) fieldErrors[issue.path[0]] = issue.message;
      setPasswordErrors(fieldErrors);
      return;
    }
    setPasswordErrors({});
    setChangingPassword(true);

    // Re-verify the current password before applying a new one, even
    // though the session is already authenticated -- a signed-in but
    // unattended device should not let anyone with access to it change
    // the password without knowing the current one.
    const { error: reauthError } = await supabase.auth.signInWithPassword({
      email: user.email,
      password: result.data.currentPassword,
    });
    if (reauthError) {
      setChangingPassword(false);
      setPasswordErrors({ currentPassword: "Current password is incorrect." });
      return;
    }

    const { error: updateError } = await supabase.auth.updateUser({ password: result.data.newPassword });
    setChangingPassword(false);
    if (updateError) {
      toast.error(updateError.message);
      return;
    }
    setPasswordForm({ currentPassword: "", newPassword: "", confirmNewPassword: "" });
    toast.success("Password changed");
  }

  async function handleChangeEmail(e) {
    e.preventDefault();
    const result = changeEmailSchema.safeParse(emailForm);
    if (!result.success) {
      const fieldErrors = {};
      for (const issue of result.error.issues) fieldErrors[issue.path[0]] = issue.message;
      setEmailErrors(fieldErrors);
      return;
    }
    setEmailErrors({});
    setChangingEmail(true);

    // Same re-verification as the password change above: an unattended,
    // signed-in device shouldn't let anyone redirect this account's email
    // (and with it, password-reset access) without knowing the password.
    const { error: reauthError } = await supabase.auth.signInWithPassword({
      email: user.email,
      password: result.data.currentPassword,
    });
    if (reauthError) {
      setChangingEmail(false);
      setEmailErrors({ currentPassword: "Current password is incorrect." });
      return;
    }

    const { data, error: updateError } = await supabase.auth.updateUser({ email: result.data.newEmail });
    setChangingEmail(false);
    if (updateError) {
      toast.error(updateError.message);
      return;
    }

    setEmailForm({ newEmail: "", currentPassword: "" });
    if (data.user?.email === result.data.newEmail) {
      // The defensive fallback path -- not what local dev or the hosted
      // project actually do today, but kept in case a project config
      // ever does skip confirmation for email changes specifically.
      toast.success("Email changed");
      setEmailChangePending(false);
    } else {
      // The real path, confirmed on this project's local and hosted
      // config alike: the address on the session stays the old one
      // until the confirmation link sent to the new address is clicked.
      setEmailChangePending(true);
    }
  }

  async function handleExport() {
    try {
      const data = await exportUserData(supabase, user.id);
      downloadJson(`deutschtogether-export-${user.id}.json`, data);
      toast.success("Export downloaded");
    } catch (err) {
      toast.error(`Could not export your data: ${err.message}`);
    }
  }

  async function handleDelete() {
    const { error } = await deleteAccount(supabase);
    if (error) {
      toast.error("Could not delete account: " + error.message);
      return;
    }
    toast.success("Account deleted");
    await signOut();
    // Found during the beta-readiness audit: router.push("/") here raced
    // against the (app) layout's own useRequireAuth redirect-to-/login
    // (fired by the same signOut() making the session null while this
    // page was still mounted inside that layout) -- the account was
    // really deleted, but the user could land on /login instead of the
    // public landing page. A hard navigation can't lose that race because
    // it discards the whole React tree instead of competing with it.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- intentional, see comment above
    window.location.href = "/";
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div><p className="eyebrow mb-1">Your account</p><h1>Settings</h1></div>

      <Card>
        <CardHeader><CardTitle className="text-base">Profile</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={saveProfile} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="settings-display-name">Display name</Label>
              <Input id="settings-display-name" value={profileForm.displayName} onChange={(e) => setProfileForm((f) => ({ ...f, displayName: e.target.value }))} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="settings-bio">Bio (optional)</Label>
              <Textarea id="settings-bio" value={profileForm.bio} onChange={(e) => setProfileForm((f) => ({ ...f, bio: e.target.value }))} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="settings-timezone">Timezone</Label>
              <Select value={profileForm.timezone} onValueChange={(v) => setProfileForm((f) => ({ ...f, timezone: v }))}>
                <SelectTrigger id="settings-timezone"><SelectValue /></SelectTrigger>
                <SelectContent className="max-h-72">
                  {timezones.map((tz) => <SelectItem key={tz} value={tz}>{tz}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="settings-explanation-lang">Preferred explanation language</Label>
              <Select
                value={profileForm.preferredExplanationLanguage}
                onValueChange={(v) => setProfileForm((f) => ({ ...f, preferredExplanationLanguage: v }))}
              >
                <SelectTrigger id="settings-explanation-lang"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {EXPLANATION_LANGUAGES.map((l) => (
                    <SelectItem key={l} value={l}>{{ en: "English", de: "Deutsch" }[l]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button type="submit">Save profile</Button>
          </form>
        </CardContent>
      </Card>

      {prefsForm && (
        <Card>
          <CardHeader><CardTitle className="text-base">Learning preferences</CardTitle></CardHeader>
          <CardContent>
            <form onSubmit={savePrefs} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="settings-current-level">Current level</Label>
                  <Select value={prefsForm.currentLevel} onValueChange={(v) => setPrefsForm((f) => ({ ...f, currentLevel: v }))}>
                    <SelectTrigger id="settings-current-level"><SelectValue /></SelectTrigger>
                    <SelectContent>{CEFR_LEVELS.map((l) => <SelectItem key={l} value={l}>{l}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="settings-target-level">Target level</Label>
                  <Select value={prefsForm.targetLevel} onValueChange={(v) => setPrefsForm((f) => ({ ...f, targetLevel: v }))}>
                    <SelectTrigger id="settings-target-level"><SelectValue /></SelectTrigger>
                    <SelectContent>{CEFR_LEVELS.map((l) => <SelectItem key={l} value={l}>{l}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="settings-minutes-per-day">Minutes available per day</Label>
                <Input
                  id="settings-minutes-per-day"
                  type="number"
                  min={5}
                  max={240}
                  value={prefsForm.availableMinutesPerDay}
                  onChange={(e) => setPrefsForm((f) => ({ ...f, availableMinutesPerDay: Number(e.target.value) }))}
                />
              </div>
              <div className="space-y-1">
                <Label>Preferred study days</Label>
                <div className="flex flex-wrap gap-3">
                  {DAYS.map((d, i) => (
                    <label key={i} className="flex items-center gap-2 text-sm">
                      <Checkbox checked={prefsForm.preferredStudyDays.includes(i)} onCheckedChange={() => toggleDay(i)} />
                      {d}
                    </label>
                  ))}
                </div>
              </div>
              <Button type="submit">Save preferences</Button>
            </form>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Email</CardTitle>
          <CardDescription>Your current sign-in email is <strong>{user?.email}</strong>.</CardDescription>
        </CardHeader>
        <CardContent>
          {emailChangePending && (
            <p className="text-sm mb-3 rounded-md border bg-muted/40 px-3 py-2">
              Check your inbox for a confirmation link to finish changing your email. Your sign-in
              email stays <strong>{user?.email}</strong> until you confirm it.
            </p>
          )}
          <form onSubmit={handleChangeEmail} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="settings-new-email">New email</Label>
              <Input
                id="settings-new-email"
                type="email"
                autoComplete="email"
                value={emailForm.newEmail}
                onChange={(e) => setEmailForm((f) => ({ ...f, newEmail: e.target.value }))}
              />
              {emailErrors.newEmail && <p className="text-sm text-destructive">{emailErrors.newEmail}</p>}
            </div>
            <div className="space-y-1">
              <Label htmlFor="settings-email-current-password">Confirm your password</Label>
              <Input
                id="settings-email-current-password"
                type="password"
                autoComplete="current-password"
                value={emailForm.currentPassword}
                onChange={(e) => setEmailForm((f) => ({ ...f, currentPassword: e.target.value }))}
              />
              {emailErrors.currentPassword && <p className="text-sm text-destructive">{emailErrors.currentPassword}</p>}
            </div>
            <Button type="submit" disabled={changingEmail}>
              {changingEmail ? "Changing..." : "Change email"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Password</CardTitle>
          <CardDescription>Change your password without signing out.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleChangePassword} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="settings-current-password">Current password</Label>
              <Input
                id="settings-current-password"
                type="password"
                autoComplete="current-password"
                value={passwordForm.currentPassword}
                onChange={(e) => setPasswordForm((f) => ({ ...f, currentPassword: e.target.value }))}
              />
              {passwordErrors.currentPassword && <p className="text-sm text-destructive">{passwordErrors.currentPassword}</p>}
            </div>
            <div className="space-y-1">
              <Label htmlFor="settings-new-password">New password</Label>
              <Input
                id="settings-new-password"
                type="password"
                autoComplete="new-password"
                value={passwordForm.newPassword}
                onChange={(e) => setPasswordForm((f) => ({ ...f, newPassword: e.target.value }))}
              />
              {passwordErrors.newPassword && <p className="text-sm text-destructive">{passwordErrors.newPassword}</p>}
            </div>
            <div className="space-y-1">
              <Label htmlFor="settings-confirm-new-password">Confirm new password</Label>
              <Input
                id="settings-confirm-new-password"
                type="password"
                autoComplete="new-password"
                value={passwordForm.confirmNewPassword}
                onChange={(e) => setPasswordForm((f) => ({ ...f, confirmNewPassword: e.target.value }))}
              />
              {passwordErrors.confirmNewPassword && <p className="text-sm text-destructive">{passwordErrors.confirmNewPassword}</p>}
            </div>
            <Button type="submit" disabled={changingPassword}>
              {changingPassword ? "Changing..." : "Change password"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Your data</CardTitle>
          <CardDescription>Export everything you&apos;ve stored, or permanently delete your account.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={handleExport}>Export my data (JSON)</Button>
          <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
            <Button variant="destructive" onClick={() => setDeleteOpen(true)}>Delete my account</Button>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Delete your account permanently?</DialogTitle>
                <CardDescription>
                  This cannot be undone. All your lessons progress, flashcards, mistakes, group
                  memberships and assessment history will be permanently deleted. Consider exporting
                  your data first.
                </CardDescription>
              </DialogHeader>
              <Label htmlFor="delete-confirmation">Type DELETE to confirm</Label>
              <Input id="delete-confirmation" placeholder='Type "DELETE" to confirm' value={deleteConfirm} onChange={(e) => setDeleteConfirm(e.target.value)} />
              <DialogFooter>
                <Button variant="destructive" disabled={deleteConfirm !== "DELETE"} onClick={handleDelete}>
                  Permanently delete
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </CardContent>
      </Card>
    </div>
  );
}
