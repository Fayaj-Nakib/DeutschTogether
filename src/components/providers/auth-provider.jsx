"use client";

import { createContext, useContext, useEffect, useMemo, useState, useCallback } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

const AuthContext = createContext(undefined);

export function AuthProvider({ children }) {
  const supabase = getSupabaseBrowserClient();
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [role, setRole] = useState("learner");
  const [onboardingCompleted, setOnboardingCompleted] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = useCallback(
    async (userId) => {
      if (!userId) {
        setProfile(null);
        setRole("learner");
        setOnboardingCompleted(null);
        return;
      }
      const [{ data: profileRow }, { data: roleRow }, { data: prefsRow }] = await Promise.all([
        supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
        supabase.from("user_roles").select("role").eq("user_id", userId).maybeSingle(),
        supabase.from("learner_preferences").select("onboarding_completed_at").eq("user_id", userId).maybeSingle(),
      ]);
      setProfile(profileRow ?? null);
      setRole(roleRow?.role ?? "learner");
      setOnboardingCompleted(!!prefsRow?.onboarding_completed_at);
    },
    [supabase]
  );

  useEffect(() => {
    let active = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session ?? null);
      loadProfile(data.session?.user?.id).finally(() => active && setLoading(false));
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
      loadProfile(newSession?.user?.id);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refreshProfile = useCallback(() => loadProfile(session?.user?.id), [loadProfile, session]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
  }, [supabase]);

  const value = useMemo(
    () => ({
      session,
      user: session?.user ?? null,
      profile,
      role,
      isAdmin: role === "admin",
      // null while loading/signed-out; a real boolean once a session's
      // learner_preferences row has been fetched. Callers that need to
      // gate on this (see useRequireAuth) should wait for `!loading`.
      onboardingCompleted,
      loading,
      refreshProfile,
      signOut,
    }),
    [session, profile, role, onboardingCompleted, loading, refreshProfile, signOut]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
