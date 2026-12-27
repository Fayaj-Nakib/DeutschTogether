"use client";

import { useEffect, useRef, useState } from "react";
import { AudioLines, Play, Square, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useGermanSpeech, speechStatusMessage } from "@/hooks/use-german-speech";
import { SPEECH_RATES, playAllPauseMs } from "@/lib/speech";
import { cn } from "cn";

/**
 * A grid of independently playable audio tiles, all visible at once (no
 * pagination, tabs or carousel). Used for the alphabet and for numbers 0-20.
 *
 * items: [{ key, display, speech, label, caption? }]
 *   display - what the tile shows (e.g. "C" or "7")
 *   speech  - exact text sent to the German voice (e.g. "Ze", "sieben")
 *   label   - accessible name fragment (e.g. "Letter C")
 *   caption - optional small German text under the display (e.g. "sieben")
 *
 * Behaviour: one utterance at a time (a new tile interrupts the current
 * one), the playing tile is highlighted until playback ends, stops or
 * fails, "Play all" walks the tiles in order with a short pause, "Stop"
 * cancels, and Normal/Slow changes the rate. Nothing here writes learner
 * progress: listening is exploration, not evidence of mastery.
 */
export function AudioMatrix({ items, title, playAllLabel = "Play all", className, testId }) {
  const { voiceState, canPlay, speak, stop } = useGermanSpeech();
  const [activeKey, setActiveKey] = useState(null);
  const [playingAll, setPlayingAll] = useState(false);
  const [rateName, setRateName] = useState("normal");
  const [error, setError] = useState(null);
  const runRef = useRef(0); // increments to invalidate any running sequence

  useEffect(() => () => {
    runRef.current += 1;
  }, []);

  const rate = SPEECH_RATES[rateName];
  const status = speechStatusMessage(voiceState);

  async function playOne(item) {
    if (!canPlay) return;
    const run = ++runRef.current; // cancels a running "Play all"
    setPlayingAll(false);
    setError(null);
    setActiveKey(item.key);
    const result = await speak(item.speech, { rate });
    if (runRef.current !== run) return; // superseded by a newer click
    setActiveKey(null);
    if (result.status === "error") setError("The audio could not play. Please try again.");
  }

  async function playAll() {
    if (!canPlay) return;
    const run = ++runRef.current;
    setPlayingAll(true);
    setError(null);
    for (const item of items) {
      if (runRef.current !== run) return;
      setActiveKey(item.key);
      const result = await speak(item.speech, { rate });
      if (runRef.current !== run) return;
      if (result.status === "error") {
        setError("The audio could not play. Please try again.");
        break;
      }
      if (result.status === "interrupted") break;
      setActiveKey(null);
      await new Promise((r) => setTimeout(r, playAllPauseMs(rate)));
    }
    if (runRef.current === run) {
      setActiveKey(null);
      setPlayingAll(false);
    }
  }

  function stopAll() {
    runRef.current += 1;
    stop();
    setActiveKey(null);
    setPlayingAll(false);
  }

  const activeItem = items.find((i) => i.key === activeKey);

  return (
    <section className={cn("space-y-3", className)} aria-label={title} data-testid={testId}>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Audio controls">
        {playingAll ? (
          <Button type="button" variant="outline" className="h-11 px-4" onClick={stopAll}>
            <Square className="size-4" /> Stop
          </Button>
        ) : (
          <Button type="button" variant="outline" className="h-11 px-4" onClick={playAll} disabled={!canPlay}>
            <Play className="size-4" /> {playAllLabel}
          </Button>
        )}
        {!playingAll && activeKey && (
          <Button type="button" variant="ghost" className="h-11 px-4" onClick={stopAll}>
            <Square className="size-4" /> Stop
          </Button>
        )}
        <div className="inline-flex rounded-lg border p-0.5" role="group" aria-label="Playback speed">
          {[
            ["normal", "Normal speed"],
            ["slow", "Slow"],
          ].map(([name, label]) => (
            <button
              key={name}
              type="button"
              aria-pressed={rateName === name}
              onClick={() => setRateName(name)}
              className={cn(
                "h-10 rounded-md px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                rateName === name ? "bg-primary text-primary-foreground font-medium" : "text-muted-foreground hover:bg-muted"
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {status && (
        <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground" role="note" data-testid="speech-status">
          {status}
        </p>
      )}
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}

      <div className="@container max-w-lg">
        <ul className="grid grid-cols-5 gap-1 @[19rem]:grid-cols-6 @[19rem]:gap-1.5 @[28rem]:gap-2" role="list">
          {items.map((item) => {
            const active = item.key === activeKey;
            return (
              <li key={item.key}>
                <button
                  type="button"
                  onClick={() => playOne(item)}
                  disabled={!canPlay}
                  aria-label={`${item.label}. Play German pronunciation`}
                  data-active={active ? "true" : undefined}
                  className={cn(
                    "relative flex w-full min-h-14 flex-col items-center justify-center gap-0.5 rounded-lg border bg-card px-1 py-1.5",
                    "outline-none transition-colors motion-reduce:transition-none hover:bg-muted",
                    "focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:border-ring",
                    "disabled:cursor-not-allowed disabled:opacity-60",
                    active && "border-primary bg-primary/10 ring-2 ring-primary"
                  )}
                >
                  <span lang="de" className="text-2xl font-semibold leading-none @[28rem]:text-3xl">
                    {item.display}
                  </span>
                  {item.caption && (
                    <span lang="de" className="max-w-full truncate text-[11px] leading-tight text-muted-foreground">
                      {item.caption}
                    </span>
                  )}
                  {active ? (
                    <AudioLines className="size-3.5 text-primary motion-safe:animate-pulse" aria-hidden="true" />
                  ) : (
                    <Volume2 className="size-3.5 text-muted-foreground" aria-hidden="true" />
                  )}
                  {active && <span className="sr-only">Playing</span>}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <p className="sr-only" aria-live="polite">
        {activeItem ? `Playing ${activeItem.label}` : ""}
      </p>
    </section>
  );
}
