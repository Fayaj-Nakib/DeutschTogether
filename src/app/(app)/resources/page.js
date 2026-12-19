"use client";

import { useEffect, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ExternalLink } from "lucide-react";

export default function ResourcesPage() {
  const supabase = getSupabaseBrowserClient();
  const [resources, setResources] = useState(undefined);

  useEffect(() => {
    supabase
      .from("curriculum_resources")
      .select("*")
      .is("lesson_id", null)
      .order("provider")
      .then(({ data }) => setResources(data ?? []));
  }, [supabase]);

  if (resources === undefined) return <Skeleton className="h-64" />;

  const byProvider = resources.reduce((acc, r) => {
    (acc[r.provider] ??= []).push(r);
    return acc;
  }, {});

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Resource library</h1>
        <p className="text-muted-foreground">
          Curated links to legitimate, mostly free external German-learning resources. We link to
          these providers' own sites rather than reproducing their material.
        </p>
      </div>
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
