"use client";

import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { useAsyncData } from "@/hooks/use-async-data";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/error-state";
import { ExternalLink } from "lucide-react";

export default function ResourcesPage() {
  const supabase = getSupabaseBrowserClient();
  const { data: resources, error, reload } = useAsyncData(async () => {
    const { data, error: queryError } = await supabase
      .from("curriculum_resources")
      .select("*")
      .is("lesson_id", null)
      .order("provider");
    if (queryError) throw queryError;
    return data ?? [];
  }, []);

  if (error) return <ErrorState message={`Could not load resources: ${error}`} onRetry={reload} />;
  if (resources === undefined) return <Skeleton className="h-64" />;

  const byProvider = resources.reduce((acc, r) => {
    (acc[r.provider] ??= []).push(r);
    return acc;
  }, {});

  return (
    <div className="space-y-6">
      <div className="page-intro">
        <p className="eyebrow">Explore beyond your lesson</p>
        <h1 className="text-2xl font-bold">Resource library</h1>
        <p className="text-muted-foreground">
          Curated links to legitimate, mostly free external German-learning resources. We link to
          these providers&apos; own sites rather than reproducing their material.
        </p>
      </div>
      {resources.length === 0 && <p>No resources are available yet. Your lessons include original examples and practice while this library is being prepared.</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        {Object.entries(byProvider).map(([provider, items]) => (
          <Card key={provider}>
            <CardHeader>
              <CardTitle className="text-base">{provider}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {items.map((r) => (
                <a
                  key={r.id}
                  href={r.url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-start gap-2 text-sm hover:underline"
                >
                  <ExternalLink className="size-3.5 mt-0.5 shrink-0 text-primary" />
                  <span>
                    {r.title}
                    {r.description && <CardDescription className="mt-0.5">{r.description}</CardDescription>}
                  </span>
                </a>
              ))}
              <Badge variant="outline" className="mt-1">{items[0].resource_type}</Badge>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
