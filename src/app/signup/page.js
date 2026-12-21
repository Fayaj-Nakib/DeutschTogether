"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { getRegistrationMode, validateRegistrationLink } from "@/lib/queries/registration";
import { signUpSchema } from "@/lib/validation/schemas";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { AuthLayout } from "@/components/brand/auth-layout";

// Supabase's GoTrue wraps any error raised inside the handle_new_user()
// trigger (including the private-beta invitation check in
// 00015_beta_invitations.sql, and the link-token checks added by
// 00043_registration_modes.sql) into this generic message, so a real
// database error and "you weren't invited"/"your link didn't work" look
// identical at the HTTP layer. In this codebase the trigger has exactly
// one way to raise during a normal signup, so it's safe to treat this
// specific message as a registration-gate rejection rather than a generic
// failure -- confirmed empirically against the local stack (see
// docs/BETA_READINESS_REPORT.md). The link-specific pre-checks below
// (getRegistrationMode/validateRegistrationLink) exist precisely so a
// visitor sees a specific reason *before* hitting this generic wall,
// rather than relying on parsing it further.
const REGISTRATION_REJECTION_PATTERN = /database error saving new user/i;

const LINK_INVALID_COPY = {
  not_found: "That registration link doesn't exist. Double-check the link your class or group shared with you.",
  revoked: "That registration link has been revoked. Ask whoever shared it for a current one.",
  expired: "That registration link has expired. Ask whoever shared it for a current one.",
  exhausted: "That registration link has already reached its maximum number of signups. Ask whoever shared it for a current one.",
};

export default function SignUpPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-muted/40 px-4">
          <Skeleton className="h-96 w-full max-w-md" />
        </div>
      }
    >
      <SignUpContent />
    </Suspense>
  );
}

function SignUpContent() {
  const supabase = getSupabaseBrowserClient();
  const router = useRouter();
  const searchParams = useSearchParams();
  const linkToken = searchParams.get("link");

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

  // Registration-gate state, resolved before the visitor fills in
  // anything: undefined while loading, then either a validated link
  // ({ valid, reason, label }) or, with no `?link=` param, the admin's
  // current mode string. A UX pre-check only (docs/ARCHITECTURE.md) --
  // handle_new_user() re-validates everything server-side at actual
  // signup time regardless of what this resolves to.
  const [linkState, setLinkState] = useState(undefined);
  const [mode, setMode] = useState(undefined);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        if (linkToken) {
          const result = await validateRegistrationLink(supabase, linkToken);
          if (!cancelled) setLinkState(result);
        } else {
          const result = await getRegistrationMode(supabase);
          if (!cancelled) setMode(result);
        }
      } catch {
        // Fails open to the plain signup form -- a transient network/RPC
        // error here must never block a legitimate signup; the real gate
        // (handle_new_user()) still enforces everything server-side.
        if (!cancelled) {
          if (linkToken) setLinkState({ valid: true, reason: "ok", label: null });
          else setMode("invite_only");
        }
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [supabase, linkToken]);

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
      options: {
        data: {
          display_name: result.data.displayName,
          ...(linkToken ? { registration_link_token: linkToken } : {}),
        },
      },
    });

    setSubmitting(false);

    if (error) {
      setFormError(
        REGISTRATION_REJECTION_PATTERN.test(error.message)
          ? linkToken
            ? "That registration link didn't work -- it may have just expired, been revoked, or reached its use limit. Ask whoever shared it for a current one."
            : "This app requires an invitation or a registration link to sign up. Ask the person who invited you, then try again."
          : error.message
      );
      return;
    }

    if (data.session) {
      // Confirmations disabled (e.g. local dev) -- already signed in.
      // No toast here: the onboarding wizard below is reached immediately
      // and its own heading already confirms success, so a toast would
      // only sit in the way of the first "Next" click on short viewports.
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

  const stillResolvingGate = linkToken ? linkState === undefined : mode === undefined;

  if (stillResolvingGate) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-muted/40 px-4">
        <Skeleton className="h-96 w-full max-w-md" />
      </div>
    );
  }

  if (linkToken && linkState && !linkState.valid) {
    return (
      <AuthLayout eyebrow="Registration" title="Fast, aber nicht ganz." blurb="Almost -- this particular link needs attention first.">
        <Card>
          <CardHeader>
            <CardTitle>This link isn&apos;t valid</CardTitle>
            <CardDescription>
              {LINK_INVALID_COPY[linkState.reason] ?? LINK_INVALID_COPY.not_found}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex gap-2">
            <Button variant="outline" className="flex-1" asChild>
              <Link href="/login">Log in</Link>
            </Button>
            <Button variant="outline" className="flex-1" asChild>
              <Link href="/signup">I have a different way in</Link>
            </Button>
          </CardContent>
        </Card>
      </AuthLayout>
    );
  }

  if (pendingState === "confirm") {
    return (
      <AuthLayout eyebrow="One more step" title="Fast geschafft." blurb="Almost there -- confirm your email to start learning.">
        <Card>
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
      </AuthLayout>
    );
  }

  if (pendingState === "maybe-existing") {
    return (
      <AuthLayout eyebrow="One more step" title="Fast geschafft." blurb="Almost there -- check your inbox to continue.">
        <Card>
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
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      eyebrow="Create your account"
      title="Willkommen bei uns."
      blurb="Welcome. Original A1 lessons, spaced review, and private practice with people you already know."
    >
      <Card>
        <CardHeader>
          <CardTitle>Create your account</CardTitle>
          <CardDescription>
            {linkToken && linkState?.valid
              ? linkState.label
                ? `Registering via the "${linkState.label}" invitation link. Free, no ads, no payment details required.`
                : "Registering via an invitation link. Free, no ads, no payment details required."
              : !linkToken && mode === "link"
                ? "Free, no ads, no payment details required. Registration currently needs an invitation link or a direct invite -- ask whoever runs your class or group if you don't have one yet."
                : "Free, no ads, no payment details required."}
          </CardDescription>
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
    </AuthLayout>
  );
}
