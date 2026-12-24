"use client";

import { vocabularyLabel } from "@/lib/vocabulary-label";

import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/providers/auth-provider";
import { useAsyncData } from "@/hooks/use-async-data";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { listVocabulary, createCustomVocabulary, deleteCustomVocabulary } from "@/lib/queries/vocabulary";
import { addVocabularyToFlashcards } from "@/lib/queries/curriculum";
import { customVocabularySchema } from "@/lib/validation/schemas";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { GermanCharKeys } from "@/components/exercises/german-char-keys";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/error-state";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

export default function VocabularyPage() {
  const { user } = useAuth();
  const supabase = getSupabaseBrowserClient();
  const germanWordRef = useRef(null);
  const exampleDeRef = useRef(null);
  const [tab, setTab] = useState("library");
  const [search, setSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState({
    germanWord: "",
    article: "",
    pluralForm: "",
    englishMeaning: "",
    exampleSentenceDe: "",
    exampleSentenceEn: "",
  });
  const [languageId, setLanguageId] = useState(null);

  useEffect(() => {
    supabase.from("languages").select("id").eq("code", "de").single().then(({ data }) => setLanguageId(data?.id));
  }, [supabase]);

  const {
    data: rows,
    error,
    reload: refresh,
  } = useAsyncData(() => {
    if (!user) return Promise.resolve(undefined);
    return listVocabulary(supabase, user.id, { search, mine: tab === "mine" });
  }, [user?.id, tab]);

  // Group the curriculum library by the unit each word was taught in, so
  // browsing follows the order words were actually introduced instead of
  // one flat alphabetical wall of 200+ cards. A search narrows across all
  // units at once, so it stays a flat result list instead.
  const groupedByUnit =
    tab === "library" && !search && rows
      ? (() => {
          const groups = new Map();
          const stray = [];
          for (const v of rows) {
            const unit = v.lessons?.modules;
            if (!unit) { stray.push(v); continue; }
            const key = unit.week_number;
            if (!groups.has(key)) groups.set(key, { module: unit, lessonOrder: new Map(), words: [] });
            const group = groups.get(key);
            group.words.push(v);
            if (!group.lessonOrder.has(v.lessons.title)) {
              group.lessonOrder.set(v.lessons.title, v.lessons.sort_order);
            }
          }
          const sorted = [...groups.values()].sort((a, b) => a.module.week_number - b.module.week_number);
          for (const g of sorted) {
            g.words.sort((a, b) => {
              const la = g.lessonOrder.get(a.lessons.title) ?? 0;
              const lb = g.lessonOrder.get(b.lessons.title) ?? 0;
              return la - lb || a.german_word.localeCompare(b.german_word);
            });
          }
          return { sorted, stray };
        })()
      : null;

  async function handleSearch(e) {
    e.preventDefault();
    refresh();
  }

  async function addToDeck(vocabularyId) {
    try {
      await addVocabularyToFlashcards(supabase, user.id, [vocabularyId]);
      toast.success("Added to your flashcard deck");
    } catch (e) { toast.error(e.message); }
  }

  async function handleCreate(e) {
    e.preventDefault();
    const result = customVocabularySchema.safeParse(form);
    if (!result.success) {
      toast.error(result.error.issues[0].message);
      return;
    }
    const { error } = await createCustomVocabulary(supabase, user.id, languageId, result.data);
    if (error) {
      toast.error(error.message);
      return;
    }
    setDialogOpen(false);
    setForm({ germanWord: "", article: "", pluralForm: "", englishMeaning: "", exampleSentenceDe: "", exampleSentenceEn: "" });
    toast.success("Word added");
    refresh();
  }

  async function handleDelete(id) {
    const { error } = await deleteCustomVocabulary(supabase, id);
    if (error) { toast.error(error.message); return; }
    refresh();
  }

  function renderWordCard(v) {
    return (
      <Card key={v.id}>
        <CardContent className="pt-4">
          <div className="flex items-start justify-between">
            <div>
              <p lang="de" className="text-serif-de text-lg">{vocabularyLabel(v)}</p>
              <p className="text-sm text-muted-foreground">{v.english_meaning}</p>
            </div>
            {tab === "mine" ? (
              <Button size="icon" variant="ghost" aria-label={`Delete word: ${v.german_word}`} onClick={() => handleDelete(v.id)}>
                <Trash2 className="size-4" />
              </Button>
            ) : (
              <Button size="sm" variant="outline" onClick={() => addToDeck(v.id)}>Add</Button>
            )}
          </div>
          {v.example_sentence_de && (
            <p className="text-xs italic text-muted-foreground mt-2">{v.example_sentence_de}</p>
          )}
          {v.cefr_levels?.code && <Badge variant="secondary" className="mt-2">{v.cefr_levels.code}</Badge>}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="page-intro"><p className="eyebrow">Words you can use</p><h1>Vocabulary</h1>
          <p>Collect words in context, then retrieve them from memory in Practice.</p></div>
        {tab === "mine" && (
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button size="sm"><Plus className="size-4" /> Add word</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Add your own word</DialogTitle></DialogHeader>
              <form onSubmit={handleCreate} className="space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  <div className="col-span-2 space-y-1">
                    <Label htmlFor="vocab-german-word">German word</Label>
                    <GermanCharKeys targetRef={germanWordRef} value={form.germanWord} onInsert={(v) => setForm((f) => ({ ...f, germanWord: v }))} />
                    <Input id="vocab-german-word" ref={germanWordRef} value={form.germanWord} onChange={(e) => setForm((f) => ({ ...f, germanWord: e.target.value }))} />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="vocab-article">Article</Label>
                    <Input id="vocab-article" placeholder="der/die/das" value={form.article} onChange={(e) => setForm((f) => ({ ...f, article: e.target.value }))} />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="vocab-meaning">English meaning</Label>
                  <Input id="vocab-meaning" value={form.englishMeaning} onChange={(e) => setForm((f) => ({ ...f, englishMeaning: e.target.value }))} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="vocab-example-de">Example sentence (German)</Label>
                  <GermanCharKeys targetRef={exampleDeRef} value={form.exampleSentenceDe} onInsert={(v) => setForm((f) => ({ ...f, exampleSentenceDe: v }))} />
                  <Input id="vocab-example-de" ref={exampleDeRef} value={form.exampleSentenceDe} onChange={(e) => setForm((f) => ({ ...f, exampleSentenceDe: e.target.value }))} />
                </div>
                <DialogFooter>
                  <Button type="submit">Save</Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        )}
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="library">Curriculum library</TabsTrigger>
          <TabsTrigger value="mine">My words</TabsTrigger>
        </TabsList>

        {tab === "library" && (
          <form onSubmit={handleSearch} className="flex gap-2 mt-4 mb-2">
            <Input aria-label="Search German words" placeholder="Search German words..." value={search} onChange={(e) => setSearch(e.target.value)} />
            <Button type="submit" variant="outline">Search</Button>
          </form>
        )}

        <TabsContent value={tab} className="mt-4">
          {error ? (
            <ErrorState message={`Could not load vocabulary: ${error}`} onRetry={refresh} />
          ) : rows === undefined ? (
            <Skeleton className="h-64" />
          ) : rows.length === 0 ? (
            <p className="text-muted-foreground text-sm">No words found.</p>
          ) : groupedByUnit ? (
            <div className="space-y-8">
              {groupedByUnit.sorted.map((g) => (
                <section key={g.module.week_number}>
                  <h2 className="text-sm font-semibold mb-3">
                    Unit {g.module.week_number}: {g.module.title}
                  </h2>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {g.words.map(renderWordCard)}
                  </div>
                </section>
              ))}
              {groupedByUnit.stray.length > 0 && (
                <section>
                  <h2 className="text-sm font-semibold mb-3">Other words</h2>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {groupedByUnit.stray.map(renderWordCard)}
                  </div>
                </section>
              )}
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {rows.map(renderWordCard)}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
