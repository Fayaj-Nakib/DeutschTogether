"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { resetPasswordSchema } from "@/lib/validation/schemas";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { AuthLayout } from "@/components/brand/auth-layout";

/**
 * Landed on from the password-reset email link. The Supabase client
 * (detectSessionInUrl: true) parses the recovery token in the URL and
 * establishes a short-lived "recovery" session automatically -- but that
 * can happen either before or after this component's effects run, so this
 * checks the current session *and* listens for the auth event, instead of
 * assuming one or the other always wins the race.
 */
export default function ResetPasswordPage() {
  const supabase = getSupabaseBrowserClient();
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [checked, setChecked] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;

    supabase.auth.getSession().then(({ data }) => {
      if (active && data.session) {
        setReady(true);
        setChecked(true);
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === "PASSWORD_RECOVERY" || session) {
        setReady(true);
        setChecked(true);
      }
    });

    // The recovery link's token is invalid/expired/missing if nothing
    // establishes a session within a few seconds of landing here.
    const timer = setTimeout(() => {
      if (active) setChecked(true);
    }, 4000);

    return () => {
      active = false;
      listener.subscription.unsubscribe();
      clearTimeout(timer);
    };
  }, [supabase]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);

    const result = resetPasswordSchema.safeParse({ password, confirmPassword });
    if (!result.success) {
      setError(result.error.issues[0].message);
      return;
    }

    setSubmitting(true);
    const { error: updateError } = await supabase.auth.updateUser({ password: result.data.password });
    setSubmitting(false);

    if (updateError) {
      setError(updateError.message);
      return;
    }

    // Sign the recovery session out deliberately rather than leaving the
    // user logged in from it -- the reset link may have been opened in a
    // shared inbox/device, so a fresh, explicit login is the safer default.
    await supabase.auth.signOut();
    toast.success("Password updated. Please log in.");
    router.push("/login");
  }

  if (!checked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-muted/40 px-4">
        <Skeleton className="h-48 w-full max-w-md" />
      </div>
    );
  }

  if (!ready) {
    return (
      <AuthLayout eyebrow="Password reset" title="Dieser Link ist abgelaufen." blurb="This link has expired -- request a fresh one.">
        <Card>
          <CardHeader>
            <CardTitle>This link is invalid or has expired</CardTitle>
            <CardDescription>Request a new password reset link and try again.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" className="w-full" asChild>
              <Link href="/forgot-password">Request a new link</Link>
            </Button>
          </CardContent>
        </Card>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout eyebrow="Password reset" title="Fast fertig." blurb="Almost done -- choose a new password to finish.">
      <Card>
        <CardHeader>
          <CardTitle>Set a new password</CardTitle>
          <CardDescription>Choose a new password for your account.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div className="space-y-2">
              <Label htmlFor="reset-password">New password</Label>
              <Input
                id="reset-password"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="reset-confirm-password">Confirm new password</Label>
              <Input
                id="reset-confirm-password"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </div>
            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? "Saving..." : "Set new password"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </AuthLayout>
  );
}
