"use client";

import { useState } from "react";
import Link from "next/link";
import { useAuth } from "@/components/providers/auth-provider";
import { useAsyncData } from "@/hooks/use-async-data";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { scheduleGrammarPatternReview } from "@/lib/queries/grammar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/error-state";
import { toast } from "sonner";

export default function GrammarPage() {
  const { user } = useAuth();
  const supabase = getSupabaseBrowserClient();
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(null);
  const { data, error, reload } = useAsyncData(async () => {
    const result = await supabase.from("grammar_patterns").select("*").order("sort_order");
    if (result.error) throw result.error;
    return result.data;
  }, []);

  async function schedule(pattern) {
    setSaving(pattern.id);
    try {
      await scheduleGrammarPatternReview(supabase, user.id, {
        exercise_grammar_patterns: [{ grammar_pattern_id: pattern.id }],
      });
      toast.success("Pattern added to your review queue");
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(null);
    }
  }

  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Skeleton className="h-64" />;
  const patterns = data.filter((p) => `${p.title} ${p.description} ${p.example_de}`.toLowerCase().includes(search.toLowerCase()));
  return (
    <div className="space-y-8">
      <header className="page-intro">
        <p className="eyebrow">Your language toolkit</p>
        <h1>Grammar in context</h1>
        <p>Notice the pattern, say the example, then make a sentence of your own. Add the patterns you want to remember to spaced review.</p>
        <Link href="/practice" className="text-primary underline underline-offset-4">Open your review queue</Link>
      </header>
      <div className="max-w-lg space-y-2">
        <Label htmlFor="grammar-search">Find a pattern</Label>
        <Input id="grammar-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Try word order or verbs" />
        <p className="text-sm text-muted-foreground" role="status">{patterns.length} patterns</p>
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        {patterns.map((p) => (
          <article key={p.id} className="atelier-panel p-6 space-y-4">
            <div><p className="eyebrow">{p.code}</p><h2 className="text-xl font-semibold">{p.title}</h2></div>
            <p className="text-sm leading-relaxed text-muted-foreground">{p.description}</p>
            <blockquote className="border-l-2 border-terracotta/50 pl-4 space-y-1">
              <p lang="de" className="text-serif-de text-lg">{p.example_de}</p>
              <p className="text-sm text-muted-foreground">{p.example_en}</p>
            </blockquote>
            <Button variant="outline" disabled={saving !== null} onClick={() => schedule(p)}>
              {saving === p.id ? "Adding…" : "Add to spaced review"}
            </Button>
          </article>
        ))}
      </div>
      {patterns.length === 0 && <p>No patterns match. Try a shorter search or a different word.</p>}
    </div>
  );
}
