"use client";

import { vocabularyLabel } from "@/lib/vocabulary-label";

import { Suspense, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/components/providers/auth-provider";
import { useAsyncData } from "@/hooks/use-async-data";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { loadDueFlashcards, reviewFlashcard } from "@/lib/queries/vocabulary";
import { COMPETENCY_MODE_LABEL } from "@/lib/queries/competencies";
import { getWeakGrammarPatterns, RECURRING_MISTAKE_THRESHOLD } from "@/lib/queries/grammar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/error-state";
import { SpeakButton } from "@/components/exercises/speak-button";
import { PartyPopper } from "lucide-react";

const RATINGS = [
  { key: "again", label: "Again", variant: "destructive" },
  { key: "hard", label: "Hard", variant: "outline" },
  { key: "good", label: "Good", variant: "secondary" },
  { key: "easy", label: "Easy", variant: "default" },
];

export default function PracticePage() {
  return <Suspense fallback={<Skeleton className="h-64" />}><PracticeSession /></Suspense>;
}

function PracticeSession() {
  const params = useSearchParams();
  const minutes = Number(params.get("minutes"));
  const sessionLimit = minutes > 0 ? Math.min(20, Math.max(1, Math.floor(minutes / 2))) : 20;
  const { user } = useAuth();
  const supabase = getSupabaseBrowserClient();
  const [flipped, setFlipped] = useState(false);
  const [reviewedCount, setReviewedCount] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const savingRef = useRef(false);

  const {
    data: queue,
    error,
    reload,
    setData: setQueue,
  } = useAsyncData(() => {
    if (!user) return Promise.resolve(undefined);
    // Recurring grammar mistakes go first in the session, same "automatic
    // targeted remediation" signal the dashboard surfaces -- a learner who
    // only has time for a handful of cards sees the ones that matter most
    // before plain vocabulary.
    return getWeakGrammarPatterns(supabase, user.id).then((weak) =>
      loadDueFlashcards(
        supabase,
        user.id,
        sessionLimit,
        weak.filter((p) => p.mistakeCount >= RECURRING_MISTAKE_THRESHOLD).map((p) => p.pattern.id)
      )
    );
  }, [user?.id, sessionLimit]);

  async function rate(ratingKey) {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setSaveError(null);
    const current = queue[0];
    try {
      await reviewFlashcard(supabase, current, ratingKey);
      setReviewedCount((c) => c + 1);
      setFlipped(false);
      setQueue((q) => q.slice(1));
    } catch (e) {
      setSaveError(e.message || "Could not save your review. Try again.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  if (error) return <ErrorState message={`Could not load your flashcards: ${error}`} onRetry={reload} />;
  if (queue === undefined) return <Skeleton className="h-64" />;

  if (queue.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center gap-3">
        <PartyPopper className="size-10 text-primary" />
        <h1 className="text-xl font-semibold">
          {reviewedCount > 0 ? `Reviewed ${reviewedCount} card${reviewedCount === 1 ? "" : "s"}!` : "No reviews due right now"}
        </h1>
        <p className="text-muted-foreground max-w-sm">
          New words are added automatically as you complete vocabulary exercises in Learn, a
          grammar pattern joins this queue the first time you practice it, and a skill joins too
          once you&apos;ve genuinely demonstrated it. Come back later, or add your own words on the
          Vocabulary page.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Button asChild><Link href="/learn">Learn and add review cards</Link></Button>
          <Button asChild variant="outline"><Link href="/vocabulary">Choose vocabulary</Link></Button>
        </div>
      </div>
    );
  }

  const card = queue[0];
  const vocab = card.vocabulary;
  const competency = card.competencies;
  const grammarPattern = card.grammar_patterns;
  const sessionTotal = reviewedCount + queue.length;

  return (
    <div className="mx-auto max-w-lg space-y-5">
      <div>
        <div className="flex items-center justify-between mb-2">
          <p className="eyebrow">{grammarPattern ? "Grammar review" : competency ? "Review" : "Vocabulary review"}</p>
          <span className="text-sm text-muted-foreground tabular-nums">{queue.length} remaining</span>
        </div>
        <Progress value={(reviewedCount / sessionTotal) * 100} aria-label={`${reviewedCount} of ${sessionTotal} reviewed this session`} />
      </div>

      <div
        className="atelier-panel min-h-64 flex items-center justify-center cursor-pointer select-none p-8"
        onClick={() => setFlipped((f) => !f)}
      >
        {/* key={flipped} re-mounts the face on every flip, so the CSS
            animation below replays each time instead of only on first
            paint; prefers-reduced-motion is handled globally (globals.css
            forces all animation/transition durations to ~0 there). */}
        <div key={flipped ? "back" : "front"} className="text-center space-y-3 animate-[card-reveal_0.28s_ease-out]">
          {grammarPattern ? (
            !flipped ? (
              <>
                <Badge variant="outline">Grammar pattern</Badge>
                <p className="text-xl font-medium font-[var(--font-display)]">{grammarPattern.title}</p>
                <p className="text-xs text-muted-foreground pt-2">Tap to see the rule and an example.</p>
              </>
            ) : (
              <>
                <p className="text-sm">{grammarPattern.description}</p>
                <p className="text-serif-de text-lg text-primary">{grammarPattern.example_de}</p>
                <p className="text-sm text-muted-foreground">{grammarPattern.example_en}</p>
              </>
            )
          ) : competency ? (
            !flipped ? (
              <>
                <Badge variant="outline">{COMPETENCY_MODE_LABEL[competency.mode] ?? competency.mode}</Badge>
                <p className="text-xl font-medium font-[var(--font-display)]">{competency.title}</p>
                <p className="text-xs text-muted-foreground pt-2">
                  Tap to see the can-do statement, then try it again from memory.
                </p>
              </>
            ) : (
              <>
                <p className="text-sm text-muted-foreground">You&apos;ve already demonstrated this. Can you still do it?</p>
                <p className="text-base">{competency.description}</p>
              </>
            )
          ) : !flipped ? (
            <>
              <p className="text-serif-de text-3xl text-primary">
                {vocabularyLabel(vocab)}
              </p>
              {vocab.plural_form && <p className="text-sm text-muted-foreground">Plural: {vocab.plural_form}</p>}
              <div onClick={(e) => e.stopPropagation()}>
                <SpeakButton text={vocabularyLabel(vocab)} />
              </div>
              <p className="text-xs text-muted-foreground pt-2">Tap to reveal meaning</p>
            </>
          ) : (
            <>
              <p className="text-2xl font-medium font-[var(--font-display)]">{vocab.english_meaning}</p>
              {vocab.example_sentence_de && (
                <p className="text-sm italic text-muted-foreground">{vocab.example_sentence_de}</p>
              )}
              {vocab.example_sentence_en && (
                <p className="text-sm text-muted-foreground">{vocab.example_sentence_en}</p>
              )}
            </>
          )}
        </div>
      </div>

      <Button variant="outline" className="w-full" onClick={() => setFlipped((f) => !f)} aria-pressed={flipped}>
        {flipped ? "Show prompt" : "Reveal answer"}
      </Button>
      {saveError && <p role="alert" className="text-destructive text-sm">{saveError}</p>}

      {flipped && (
        <div className="grid grid-cols-4 gap-2">
          {RATINGS.map((r) => (
            <Button key={r.key} disabled={saving} variant={r.variant} onClick={() => rate(r.key)}>
              {r.label}
            </Button>
          ))}
        </div>
      )}
      {!flipped && (
        <p className="text-center text-sm text-muted-foreground">
          {grammarPattern
            ? "Flip the card, then rate how well you remembered the rule."
            : competency
              ? "Flip the card, then rate how confidently you could still do this."
              : "Flip the card, then rate how well you recalled it."}
        </p>
      )}
    </div>
  );
}
