"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/providers/auth-provider";

/**
 * Client-side route guard. Static export has no middleware, so protected
 * routes guard themselves: render a skeleton while the session loads, then
 * redirect if there turns out to be no session.
 */
export function useRequireAuth({ adminOnly = false } = {}) {
  const { session, loading, isAdmin } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    if (!session) {
      router.replace("/login");
      return;
    }
    if (adminOnly && !isAdmin) {
      router.replace("/dashboard");
    }
  }, [loading, session, isAdmin, adminOnly, router]);

  return { ready: !loading && !!session && (!adminOnly || isAdmin) };
}
