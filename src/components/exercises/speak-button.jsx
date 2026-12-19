"use client";

import { Button } from "@/components/ui/button";
import { Volume2 } from "lucide-react";

/** Plays German text with the browser's built-in speech synthesis, when available. */
export function SpeakButton({ text, lang = "de-DE", size = "sm", variant = "outline", label = "Listen" }) {
  const supported = typeof window !== "undefined" && "speechSynthesis" in window;

  function speak() {
    if (!supported) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    utterance.rate = 0.92;
    window.speechSynthesis.speak(utterance);
  }

  if (!supported) return null;

  return (
    <Button type="button" size={size} variant={variant} onClick={speak}>
      <Volume2 className="size-4" /> {label}
    </Button>
  );
}
