"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createSpeechController, loadGermanVoice } from "@/lib/speech";

/**
 * React binding for src/lib/speech.js: resolves the German voice once
 * (voices load asynchronously), owns one speech controller for the calling
 * component, and cancels playback when the component unmounts or the page
 * is hidden -- navigating away never leaves audio running.
 */
export function useGermanSpeech() {
  const [voiceState, setVoiceState] = useState({ state: "loading", voice: null });
  const controller = useMemo(() => createSpeechController(), []);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    loadGermanVoice().then((next) => {
      if (mounted.current) setVoiceState(next);
    });
    const onHide = () => controller.stop();
    window.addEventListener("pagehide", onHide);
    const onVisibility = () => {
      if (document.visibilityState === "hidden") controller.stop();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      mounted.current = false;
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onVisibility);
      controller.stop();
    };
  }, [controller]);

  const canPlay = voiceState.state === "ready" || voiceState.state === "unverified";

  return {
    voiceState: voiceState.state,
    voice: voiceState.voice,
    canPlay,
    speak: (text, options = {}) => controller.speak(text, { voice: voiceState.voice, ...options }),
    stop: () => controller.stop(),
  };
}

/** One shared, plain-English message per unavailable state (null when audio is fine). */
export function speechStatusMessage(state) {
  switch (state) {
    case "unsupported":
      return "Audio is not available in this browser. You can still read every letter and continue the lesson.";
    case "no-german-voice":
      return "No German voice is installed on this device, so audio is turned off rather than played in another language. Add a German voice in your device's speech or language settings, then reload.";
    case "unverified":
      return "This browser did not confirm a German voice. If the audio does not sound German, add a German voice in your device settings.";
    default:
      return null;
  }
}
