/**
 * German speech synthesis helpers shared by every audio control.
 *
 * Why this exists: the original SpeakButton set only `utterance.lang` and
 * let the browser choose a voice. When no German voice is installed, most
 * browsers then read German text with an English voice -- silently teaching
 * wrong pronunciation. This module selects a German voice explicitly and
 * reports, rather than hides, when one cannot be confirmed.
 *
 * Availability states (getGermanVoiceState):
 *   'unsupported'     - no Web Speech API at all.
 *   'loading'         - voices not reported yet (they load asynchronously).
 *   'ready'           - a voice whose lang starts with "de" was found.
 *   'unverified'      - the browser reports no voice list at all (some mobile
 *                       browsers); audio is still attempted with lang de-DE,
 *                       and the UI must show a visible caution.
 *   'no-german-voice' - voices exist but none is German: audio is disabled
 *                       instead of falling back to another language.
 *
 * Pure helpers (pickGermanVoice, LETTER_SPEECH) are unit tested directly.
 */

/**
 * The 30 characters of the German alphabet, in teaching order, with the text
 * sent to the speech engine. A bare character ("C") is unreliable input for
 * speech synthesis -- engines may read it as a word, a Roman numeral or an
 * English letter -- so each letter's German *name* is written out in German
 * spelling for a German voice to read. These are letter names (Duden: "ce",
 * "ge", "jot", "fau", "we", "ypsilon", "zet", "Eszett"), not the sounds the
 * letters make inside words.
 */
export const GERMAN_ALPHABET = [
  { char: "A", speech: "A", name: "a" },
  { char: "B", speech: "Be", name: "be" },
  { char: "C", speech: "Ze", name: "ce" },
  { char: "D", speech: "De", name: "de" },
  { char: "E", speech: "E", name: "e" },
  { char: "F", speech: "Eff", name: "ef" },
  { char: "G", speech: "Ge", name: "ge" },
  { char: "H", speech: "Ha", name: "ha" },
  { char: "I", speech: "I", name: "i" },
  { char: "J", speech: "Jott", name: "jot" },
  { char: "K", speech: "Ka", name: "ka" },
  { char: "L", speech: "Ell", name: "el" },
  { char: "M", speech: "Emm", name: "em" },
  { char: "N", speech: "Enn", name: "en" },
  { char: "O", speech: "O", name: "o" },
  { char: "P", speech: "Pe", name: "pe" },
  { char: "Q", speech: "Ku", name: "ku" },
  { char: "R", speech: "Err", name: "er" },
  { char: "S", speech: "Ess", name: "es" },
  { char: "T", speech: "Te", name: "te" },
  { char: "U", speech: "U", name: "u" },
  { char: "V", speech: "Fau", name: "fau" },
  { char: "W", speech: "We", name: "we" },
  { char: "X", speech: "Ix", name: "ix" },
  { char: "Y", speech: "Ypsilon", name: "ypsilon" },
  { char: "Z", speech: "Zett", name: "zet" },
  { char: "Ä", speech: "Ä", name: "ä (A-Umlaut)" },
  { char: "Ö", speech: "Ö", name: "ö (O-Umlaut)" },
  { char: "Ü", speech: "Ü", name: "ü (U-Umlaut)" },
  { char: "ß", speech: "Eszett", name: "Eszett (scharfes S)" },
];

/** German number words 0-20, for the number grid. */
export const GERMAN_NUMBERS_0_20 = [
  "null", "eins", "zwei", "drei", "vier", "fünf", "sechs", "sieben", "acht", "neun", "zehn",
  "elf", "zwölf", "dreizehn", "vierzehn", "fünfzehn", "sechzehn", "siebzehn", "achtzehn", "neunzehn", "zwanzig",
].map((word, value) => ({ value, word }));

export const SPEECH_RATES = { normal: 0.9, slow: 0.6 };

/**
 * Choose the best German voice from a voice list, or null. Prefers de-DE,
 * then other German locales (de-AT, de-CH); among those, a local
 * (on-device) voice over a network voice, then the platform default.
 * Never returns a non-German voice.
 */
export function pickGermanVoice(voices) {
  const german = (voices ?? []).filter((v) => /^de([-_]|$)/i.test(v?.lang ?? ""));
  if (german.length === 0) return null;
  const score = (v) =>
    (/^de[-_]de$/i.test(v.lang) ? 4 : 0) + (v.localService ? 2 : 0) + (v.default ? 1 : 0);
  return german.slice().sort((a, b) => score(b) - score(a))[0];
}

function synth() {
  return typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null;
}

/** Synchronous best-effort state from whatever voices are currently loaded. */
export function getGermanVoiceState() {
  const s = synth();
  if (!s || typeof window.SpeechSynthesisUtterance !== "function") return { state: "unsupported", voice: null };
  const voices = s.getVoices?.() ?? [];
  if (voices.length === 0) return { state: "loading", voice: null };
  const voice = pickGermanVoice(voices);
  return voice ? { state: "ready", voice } : { state: "no-german-voice", voice: null };
}

/**
 * Resolve the German voice state, waiting up to `timeoutMs` for the
 * asynchronous `voiceschanged` event. If the browser never reports any
 * voices, resolves 'unverified' (audio may still work; the UI must say the
 * voice could not be confirmed).
 */
export function loadGermanVoice(timeoutMs = 2000) {
  const initial = getGermanVoiceState();
  if (initial.state !== "loading") return Promise.resolve(initial);
  const s = synth();
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      const next = getGermanVoiceState();
      if (next.state === "loading") return; // still nothing; wait for timeout
      done = true;
      s.removeEventListener?.("voiceschanged", finish);
      clearTimeout(timer);
      resolve(next);
    };
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      s.removeEventListener?.("voiceschanged", finish);
      const next = getGermanVoiceState();
      resolve(next.state === "loading" ? { state: "unverified", voice: null } : next);
    }, timeoutMs);
    s.addEventListener?.("voiceschanged", finish);
  });
}

/**
 * One controller per audio surface. `speak()` cancels whatever this page is
 * currently saying (no overlapping audio) and resolves when the utterance
 * ends, is interrupted, or fails -- it never rejects, it resolves
 * { status: 'ended' | 'interrupted' | 'error', error? }. A watchdog resolves
 * the request if the engine never fires `end` (a known Chrome/Safari bug),
 * so a tile can never stay highlighted forever.
 */
export function createSpeechController() {
  let current = null; // { token, resolve, timer, utterance }
  let nextToken = 0;

  function settle(entry, result) {
    if (!entry || entry.settled) return;
    entry.settled = true;
    clearTimeout(entry.timer);
    if (current === entry) current = null;
    entry.resolve(result);
  }

  function stop() {
    const entry = current;
    const s = synth();
    if (s) s.cancel();
    settle(entry, { status: "interrupted" });
  }

  function speak(text, { voice = null, rate = SPEECH_RATES.normal, lang = "de-DE", onStart } = {}) {
    const s = synth();
    if (!s || typeof window.SpeechSynthesisUtterance !== "function") {
      return Promise.resolve({ status: "error", error: "unsupported" });
    }
    stop();
    return new Promise((resolve) => {
      const entry = { token: ++nextToken, resolve, settled: false, timer: null, utterance: null };
      current = entry;
      const utterance = new window.SpeechSynthesisUtterance(text);
      entry.utterance = utterance; // keep a reference: Safari can GC an unreferenced utterance mid-speech
      utterance.lang = voice?.lang ?? lang;
      if (voice) utterance.voice = voice;
      utterance.rate = rate;
      utterance.onstart = () => {
        if (!entry.settled) onStart?.();
      };
      utterance.onend = () => settle(entry, { status: "ended" });
      utterance.onerror = (event) => {
        const code = event?.error;
        settle(entry, code === "interrupted" || code === "canceled" ? { status: "interrupted" } : { status: "error", error: code ?? "unknown" });
      };
      // Generous upper bound: ~ 1.2 s per word at the chosen rate, minimum 4 s.
      const words = String(text).split(/\s+/).filter(Boolean).length || 1;
      entry.timer = setTimeout(() => settle(entry, { status: "ended", timedOut: true }), Math.max(4000, (words * 1200) / rate));
      try {
        s.speak(utterance);
      } catch (error) {
        settle(entry, { status: "error", error: error?.message ?? "speak-failed" });
      }
    });
  }

  return { speak, stop, isSpeaking: () => current != null };
}

/** Pause between items of a sequential "Play all", by rate. */
export function playAllPauseMs(rate) {
  return rate <= SPEECH_RATES.slow ? 700 : 400;
}
