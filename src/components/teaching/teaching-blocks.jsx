"use client";

import { useEffect, useRef, useState } from "react";
import { Play, Square, Volume2 } from "lucide-react";
import { AudioMatrix } from "@/components/teaching/audio-matrix";
import { Button } from "@/components/ui/button";
import { GERMAN_ALPHABET, GERMAN_NUMBERS_0_20, SPEECH_RATES, playAllPauseMs } from "@/lib/speech";
import { useGermanSpeech, speechStatusMessage } from "@/hooks/use-german-speech";
import { cn } from "cn";

/**
 * Curriculum-data-driven teaching components. An explanation exercise opts
 * in with `content.interactive = { kind, ... }` (see docs/CURRICULUM.md);
 * an unknown kind renders nothing, so older clients and older content keep
 * working unchanged.
 */
export function TeachingBlock({ block }) {
  if (!block || typeof block !== "object") return null;
  switch (block.kind) {
    case "alphabet_matrix":
      return <AlphabetMatrix />;
    case "number_grid":
      return <NumberGrid from={block.from ?? 0} to={block.to ?? 20} />;
    case "conjugation_table":
      return <ConjugationTable {...block} />;
    case "comparison_table":
      return <ComparisonTable {...block} />;
    default:
      return null;
  }
}

export function AlphabetMatrix() {
  const items = GERMAN_ALPHABET.map((l) => ({ key: l.char, display: l.char, speech: l.speech, label: `Letter ${l.char}` }));
  return <AudioMatrix items={items} title="German alphabet: 30 letters" playAllLabel="Play all letters" testId="alphabet-matrix" />;
}

export function NumberGrid({ from = 0, to = 20 }) {
  const items = GERMAN_NUMBERS_0_20.filter((n) => n.value >= from && n.value <= to).map((n) => ({
    key: String(n.value),
    display: String(n.value),
    caption: n.word,
    speech: n.word,
    label: `${n.value}, ${n.word}`,
  }));
  return <AudioMatrix items={items} title={`Numbers ${from} to ${to}`} playAllLabel="Play all numbers" testId="number-grid" />;
}

/**
 * rows: [{ pronoun, form, changed? }] -- `changed` marks a stem change.
 * Marked with text ("changes") and weight, never by colour alone.
 */
export function ConjugationTable({ verb, translation, rows = [], note }) {
  const { canPlay, speak } = useGermanSpeech();
  return (
    <figure className="space-y-2">
      <figcaption className="text-sm font-medium">
        <span lang="de">{verb}</span>
        {translation && <span className="text-muted-foreground"> — {translation}</span>}
      </figcaption>
      <table className="w-full max-w-md border-collapse text-sm">
        <thead>
          <tr className="border-b text-left text-xs text-muted-foreground">
            <th scope="col" className="py-1.5 pr-3 font-medium">Person</th>
            <th scope="col" className="py-1.5 pr-3 font-medium">Form</th>
            <th scope="col" className="py-1.5 font-medium"><span className="sr-only">Listen</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.pronoun} className={cn("border-b last:border-0", r.changed && "bg-muted/50")}>
              <th scope="row" lang="de" className="py-1.5 pr-3 text-left font-normal">{r.pronoun}</th>
              <td lang="de" className={cn("py-1.5 pr-3", r.changed && "font-semibold")}>
                {r.form}
                {r.changed && <span className="ml-2 rounded border px-1 text-[10px] font-normal text-muted-foreground" lang="en">changes</span>}
              </td>
              <td className="py-1">
                <button
                  type="button"
                  disabled={!canPlay}
                  onClick={() => speak(`${r.pronoun.split("/")[0]} ${r.form}`)}
                  aria-label={`Listen: ${r.pronoun} ${r.form}`}
                  className="inline-flex size-11 items-center justify-center rounded-md hover:bg-muted outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
                >
                  <Volume2 className="size-4" aria-hidden="true" />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
    </figure>
  );
}

/** columns: ["", "heißen", "sein"]; rows: [["Use", "...", "..."], ...]. First column is the row header. */
export function ComparisonTable({ caption, columns = [], rows = [], germanColumns = [] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[16rem] border-collapse text-sm">
        {caption && <caption className="mb-2 text-left text-sm font-medium">{caption}</caption>}
        <thead>
          <tr className="border-b text-left text-xs text-muted-foreground">
            {columns.map((c, i) => (
              <th key={i} scope="col" className="py-1.5 pr-3 font-medium" lang={germanColumns.includes(i) ? "de" : undefined}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, ri) => (
            <tr key={ri} className="border-b align-top last:border-0">
              {row.map((cell, ci) =>
                ci === 0 ? (
                  <th key={ci} scope="row" className="py-1.5 pr-3 text-left font-medium">{cell}</th>
                ) : (
                  <td key={ci} className="py-1.5 pr-3" lang={germanColumns.includes(ci) ? "de" : undefined}>{cell}</td>
                )
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Parse "Speaker: text" lines. Returns null unless it is a real dialogue (2+ lines, 2+ speakers). */
export function parseDialogue(text) {
  if (typeof text !== "string") return null;
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const parsed = [];
  for (const line of lines) {
    const m = line.match(/^([^:]{1,24}):\s+(.+)$/);
    if (!m) return null;
    parsed.push({ speaker: m[1].trim(), text: m[2].trim() });
  }
  const speakers = new Set(parsed.map((l) => l.speaker));
  return parsed.length >= 2 && speakers.size >= 2 ? parsed : null;
}

/**
 * Speaker-separated dialogue with per-line audio, whole-dialogue playback
 * and optional English. `translation` is an optional parallel
 * "Speaker: text" string; lines are matched by position.
 */
export function DialogueViewer({ lines, translation, register }) {
  const { voiceState, canPlay, speak, stop } = useGermanSpeech();
  const [active, setActive] = useState(null);
  const [playingAll, setPlayingAll] = useState(false);
  const [showEnglish, setShowEnglish] = useState(false);
  const [slow, setSlow] = useState(false);
  const runRef = useRef(0);
  useEffect(() => () => {
    runRef.current += 1;
  }, []);
  const english = parseDialogue(translation);
  const speakers = [...new Set(lines.map((l) => l.speaker))];
  const rate = slow ? SPEECH_RATES.slow : SPEECH_RATES.normal;
  const status = speechStatusMessage(voiceState);

  async function playLine(i) {
    const run = ++runRef.current;
    setPlayingAll(false);
    setActive(i);
    await speak(lines[i].text, { rate });
    if (runRef.current === run) setActive(null);
  }
  async function playAll() {
    const run = ++runRef.current;
    setPlayingAll(true);
    for (let i = 0; i < lines.length; i++) {
      if (runRef.current !== run) return;
      setActive(i);
      const result = await speak(lines[i].text, { rate });
      if (runRef.current !== run || result.status !== "ended") break;
      await new Promise((r) => setTimeout(r, playAllPauseMs(rate)));
    }
    if (runRef.current === run) {
      setActive(null);
      setPlayingAll(false);
    }
  }
  function stopAll() {
    runRef.current += 1;
    stop();
    setActive(null);
    setPlayingAll(false);
  }

  return (
    <div className="space-y-2" data-testid="dialogue-viewer">
      <div className="flex flex-wrap items-center gap-2">
        {playingAll ? (
          <Button type="button" variant="outline" className="h-10" onClick={stopAll}><Square className="size-4" /> Stop</Button>
        ) : (
          <Button type="button" variant="outline" className="h-10" onClick={playAll} disabled={!canPlay}><Play className="size-4" /> Play dialogue</Button>
        )}
        <Button type="button" variant="ghost" className="h-10" aria-pressed={slow} onClick={() => setSlow((s) => !s)}>
          {slow ? "Slow: on" : "Slow: off"}
        </Button>
        {english && (
          <Button type="button" variant="ghost" className="h-10" aria-pressed={showEnglish} onClick={() => setShowEnglish((v) => !v)}>
            {showEnglish ? "Hide English translation" : "Show English translation"}
          </Button>
        )}
        {register && <span className="rounded-full border px-2 py-0.5 text-xs text-muted-foreground">{register}</span>}
      </div>
      {status && <p className="text-xs text-muted-foreground" role="note">{status}</p>}
      <ol className="space-y-1.5">
        {lines.map((line, i) => (
          <li
            key={i}
            className={cn(
              "flex items-start gap-2 rounded-md border p-2",
              speakers.indexOf(line.speaker) % 2 === 1 && "sm:ml-8",
              active === i && "border-primary ring-1 ring-primary"
            )}
          >
            <button
              type="button"
              onClick={() => playLine(i)}
              disabled={!canPlay}
              aria-label={`Listen: ${line.speaker}, line ${i + 1}`}
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-md hover:bg-muted outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
            >
              <Volume2 className="size-4" aria-hidden="true" />
            </button>
            <div className="min-w-0 text-sm">
              <p className="text-xs font-medium text-muted-foreground">{line.speaker}</p>
              <p lang="de">{line.text}</p>
              {showEnglish && english?.[i] && <p className="text-muted-foreground">{english[i].text}</p>}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
