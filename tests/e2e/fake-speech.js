// Deterministic stand-in for the Web Speech API. It records what the app asks
// a German voice to say. It verifies playback BEHAVIOUR only -- not how any
// real voice sounds. Audible pronunciation needs listening on real devices.
export const fakeSpeech = () => {
  window.__spoken = [];
  let current = null;
  class FakeUtterance {
    constructor(text) {
      this.text = text;
    }
  }
  const synth = {
    getVoices: () => [{ lang: "de-DE", name: "Fake Deutsch", localService: true, default: true }],
    addEventListener() {},
    removeEventListener() {},
    speak(u) {
      current = u;
      window.__spoken.push({ text: u.text, lang: u.lang, voice: u.voice?.name, rate: u.rate });
      setTimeout(() => u.onstart?.(), 10);
      u.__timer = setTimeout(() => {
        if (current === u) {
          current = null;
          u.onend?.();
        }
      }, 500);
    },
    cancel() {
      window.__cancelCount = (window.__cancelCount || 0) + 1;
      if (current) {
        const u = current;
        current = null;
        clearTimeout(u.__timer);
        u.onerror?.({ error: "interrupted" });
      }
    },
  };
  Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
  Object.defineProperty(window, "SpeechSynthesisUtterance", { value: FakeUtterance, configurable: true });
};
