"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { signUpSchema } from "@/lib/validation/schemas";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { toast } from "sonner";

// Supabase's GoTrue wraps any error raised inside the handle_new_user()
// trigger (including the private-beta invitation check in
// 00015_beta_invitations.sql) into this generic message, so a real
// database error and "you weren't invited" look identical at the HTTP
// layer. In this codebase the trigger has exactly one way to raise during
// a normal signup, so it's safe to treat this specific message as the
// beta-invite rejection rather than a generic failure -- confirmed
// empirically against the local stack (see docs/BETA_READINESS_REPORT.md).
const BETA_REJECTION_PATTERN = /database error saving new user/i;

export default function SignUpPage() {
  const supabase = getSupabaseBrowserClient();
  const router = useRouter();
  const [form, setForm] = useState({ displayName: "", email: "", password: "", confirmPassword: "" });
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState(null);
  // null: showing the form. "confirm": a new, not-yet-confirmed account was
  // created and needs an email click. "maybe-existing": Supabase's
  // anti-enumeration response for an email that may already have a
  // confirmed account -- deliberately worded not to confirm or deny that.
  const [pendingState, setPendingState] = useState(null);
  const [resending, setResending] = useState(false);

  function update(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setFormError(null);

    const result = signUpSchema.safeParse(form);
    if (!result.success) {
      const fieldErrors = {};
      for (const issue of result.error.issues) {
        fieldErrors[issue.path[0]] = issue.message;
      }
      setErrors(fieldErrors);
      return;
    }
    setErrors({});
    setSubmitting(true);

    const { data, error } = await supabase.auth.signUp({
      email: result.data.email,
      password: result.data.password,
      options: { data: { display_name: result.data.displayName } },
    });

    setSubmitting(false);

    if (error) {
      setFormError(
        BETA_REJECTION_PATTERN.test(error.message)
          ? "This app is in a private beta. Ask the person who invited you to send an invitation to this email address, then try again."
          : error.message
      );
      return;
    }

    if (data.session) {
      // Confirmations disabled (e.g. local dev) -- already signed in.
      toast.success("Account created! Let's set up your learning profile.");
      router.push("/onboarding");
      return;
    }

    if (data.user && data.user.identities?.length === 0) {
      // Supabase's documented anti-enumeration response for some project
      // configurations: a fake "success" with no session and an empty
      // identities array, for an email that already has a confirmed
      // account. Not observed against this local stack's default config
      // (which instead returns a direct "User already registered" error,
      // handled by the branch above) -- kept as a defensive case in case a
      // hosted project enables stricter enumeration protection.
      setPendingState("maybe-existing");
      return;
    }

    // A new, unconfirmed account was created; GoTrue sent a confirmation
    // email. There is no session yet, so navigating to /onboarding would
    // just bounce off useRequireAuth back to /login.
    setPendingState("confirm");
  }

  async function handleResend() {
    setResending(true);
    const { error } = await supabase.auth.resend({ type: "signup", email: form.email });
    setResending(false);
    if (error) toast.error(error.message);
    else toast.success("Confirmation email re-sent.");
  }

  if (pendingState === "confirm") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-muted/40 px-4">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>Check your email</CardTitle>
            <CardDescription>
              We sent a confirmation link to <strong>{form.email}</strong>. Click it to activate your
              account, then log in.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Button variant="outline" className="w-full" onClick={handleResend} disabled={resending}>
              {resending ? "Resending..." : "Resend confirmation email"}
            </Button>
            <Button variant="ghost" className="w-full" asChild>
              <Link href="/login">Back to log in</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (pendingState === "maybe-existing") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-muted/40 px-4">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>Check your email</CardTitle>
            <CardDescription>
              If <strong>{form.email}</strong> doesn&apos;t already have an account, check your inbox for a
              confirmation link. If it does, try logging in or resetting your password instead.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex gap-2">
            <Button variant="outline" className="flex-1" asChild>
              <Link href="/login">Log in</Link>
            </Button>
            <Button variant="outline" className="flex-1" asChild>
              <Link href="/forgot-password">Forgot password</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/40 px-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Create your account</CardTitle>
          <CardDescription>Free, no ads, no payment details required.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div className="space-y-2">
              <Label htmlFor="displayName">Display name</Label>
              <Input
                id="displayName"
                value={form.displayName}
                onChange={(e) => update("displayName", e.target.value)}
                autoComplete="name"
              />
              {errors.displayName && <p className="text-sm text-destructive">{errors.displayName}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                value={form.email}
                onChange={(e) => update("email", e.target.value)}
                autoComplete="email"
              />
              {errors.email && <p className="text-sm text-destructive">{errors.email}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                value={form.password}
                onChange={(e) => update("password", e.target.value)}
                autoComplete="new-password"
              />
              {errors.password && <p className="text-sm text-destructive">{errors.password}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirmPassword">Confirm password</Label>
              <Input
                id="confirmPassword"
                type="password"
                value={form.confirmPassword}
                onChange={(e) => update("confirmPassword", e.target.value)}
                autoComplete="new-password"
              />
              {errors.confirmPassword && <p className="text-sm text-destructive">{errors.confirmPassword}</p>}
            </div>
            {formError && (
              <Alert variant="destructive">
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            )}
            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? "Creating account..." : "Create account"}
            </Button>
          </form>
          <p className="mt-4 text-center text-sm text-muted-foreground">
            Already have an account?{" "}
            <Link href="/login" className="underline underline-offset-4">
              Log in
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
