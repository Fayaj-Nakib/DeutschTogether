"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/providers/auth-provider";

/**
 * Client-side route guard. Static export has no middleware, so protected
 * routes guard themselves: render a skeleton while the session loads, then
 * redirect if there turns out to be no session.
 *
 * Also redirects to /onboarding for a confirmed, logged-in user who has
 * never completed it (hosted-beta finding: nothing previously stopped
 * such a user from landing straight on the dashboard with no course and
 * no way to discover one). `onboardingCompleted` is `null` while its own
 * fetch is in flight, so only a confirmed `false` triggers the redirect --
 * never a transient/unknown state, which avoids a false redirect during
 * the brief window right after a session change before learner_preferences
 * has been refetched for it (see auth-provider.jsx's loadProfile).
 */
export function useRequireAuth({ adminOnly = false, requireOnboarding = true } = {}) {
  const { session, loading, isAdmin, onboardingCompleted } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    if (!session) {
      router.replace("/login");
      return;
    }
    if (adminOnly && !isAdmin) {
      router.replace("/dashboard");
      return;
    }
    if (requireOnboarding && onboardingCompleted === false) {
      router.replace("/onboarding");
    }
  }, [loading, session, isAdmin, adminOnly, onboardingCompleted, requireOnboarding, router]);

  return {
    ready: !loading && !!session && (!adminOnly || isAdmin) && (!requireOnboarding || onboardingCompleted !== false),
  };
}
