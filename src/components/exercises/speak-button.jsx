"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { AudioLines, Volume2, VolumeX } from "lucide-react";
import { useGermanSpeech } from "@/hooks/use-german-speech";

/**
 * Plays German text with an explicitly selected German browser voice
 * (src/lib/speech.js). It never falls back to a non-German voice: when no
 * German voice exists it renders a disabled control with an explanation
 * instead of silently reading German with an English voice.
 */
export function SpeakButton({ text, size = "sm", variant = "outline", label = "Listen", rate }) {
  const { voiceState, canPlay, speak } = useGermanSpeech();
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);

  if (voiceState === "unsupported") return null;

  async function play() {
    setFailed(false);
    setPlaying(true);
    const result = await speak(text, rate ? { rate } : {});
    setPlaying(false);
    if (result.status === "error") setFailed(true);
  }

  if (voiceState === "no-german-voice") {
    return (
      <Button type="button" size={size} variant={variant} disabled title="No German voice is installed on this device">
        <VolumeX className="size-4" /> {label} (no German voice on this device)
      </Button>
    );
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button type="button" size={size} variant={variant} onClick={play} disabled={!canPlay} aria-busy={playing || undefined}>
        {playing ? <AudioLines className="size-4" /> : <Volume2 className="size-4" />} {label}
      </Button>
      {failed && <span role="alert" className="text-xs text-destructive">Audio could not play. Try again.</span>}
    </span>
  );
}
