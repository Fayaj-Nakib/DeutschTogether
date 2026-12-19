"use client";

import { useRequireAuth } from "@/hooks/use-require-auth";
import { AppShell } from "@/components/nav/app-shell";
import { Skeleton } from "@/components/ui/skeleton";

export default function AppLayout({ children }) {
  const { ready } = useRequireAuth();

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="w-full max-w-sm space-y-3">
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      </div>
    );
  }

  return <AppShell>{children}</AppShell>;
}
