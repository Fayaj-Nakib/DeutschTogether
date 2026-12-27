# Pronunciation verification checklist: alphabet and numbers

**Status: NOT VERIFIED.** Nobody has listened to the app's audio yet. Automated tests check which
text the app sends to the speech engine, in which language and at which rate. They cannot judge how
a voice sounds. The machine used for the 26 Dec 2026 stabilization pass had no German voice at all
(see "Environments checked"), so nothing could be heard there.

## How the audio works

- The app uses the browser's speech engine (Web Speech API), not recorded files.
- It only plays audio with a voice whose language is German (`de-*`), preferring `de-DE`. If the
  device has no German voice, the audio buttons are disabled and a note explains why. It never
  falls back to another language.
- Each tile speaks the *spoken name* of the letter, not the bare character (for example C → "Ze",
  ß → "Eszett"). The texts live in `src/lib/speech.js` (`GERMAN_ALPHABET`).
- The voice itself comes from the device, so the same letter can sound different on Windows,
  macOS/iOS and Android. **Each platform needs its own check.**

## Who should check, and how

A German teacher or native speaker, ideally. For each device:

1. Open the lesson "The German Alphabet and Spelling Your Name".
2. Tap each tile once at **Normal** speed, then again at **Slow**.
3. Use **Play all** once and listen for the gaps between letters, and check that Stop stops at once.
4. Fill in one column per device below: ✓ correct, ✗ wrong (write what you heard), ? unclear.
5. Write down the device, OS version, browser version and the voice name shown in the OS speech settings.

## Running the check on the development PC (Windows 11)

Status on 27 Dec 2026: this PC still has **no German voice** (installed voices: Microsoft David,
Mark and Zira, all en-US; Windows language list: en-US only). One of the options below must be set
up before anything can be heard. All of them are free; none needs a paid service.

### 1. Add a German voice

Pick **one**. Option A is recommended because it works offline and the app prefers local voices.

- **A. Windows German speech voices (local, recommended).**
  1. Open Settings → Time & language → Speech.
  2. Under "Manage voices" choose **Add voices**.
  3. Search "German", tick **Deutsch (Deutschland)** / German (Germany), choose Add, and wait for
     the download to finish.
  4. Close **every** Microsoft Edge window (check the system tray), then start Edge again.

  The voices are usually listed as "Microsoft … - German (Germany)"; exact names vary by Windows
  build. Use Microsoft Edge for this option: Chrome on Windows may not list voices installed this way.
- **B. Edge online voices (no installation).** A normal (not InPrivate) Microsoft Edge window may
  offer "Microsoft … Online (Natural) - German (Germany)". These need an internet connection, and
  the spoken text is sent to Microsoft's speech service. If a local German voice is also present,
  the app uses the local one.
- **C. Chrome online voice.** A normal Chrome window may offer "Google Deutsch" (online).

**Confirm which voice the app will use.** On the lesson page press F12, open Console and run:

```js
speechSynthesis.getVoices().filter(v => v.lang.startsWith("de")).map(v => `${v.name} | ${v.lang} | local=${v.localService} | default=${v.default}`)
```

The app picks a `de-DE` voice before other German voices, then a local voice before an online one,
then the default (`pickGermanVoice` in `src/lib/speech.js`). If the list is empty, the app shows its
"No German voice" note (step 3.1 below). Record the voice name in the device table.

### 2. Start the app locally

Local only: this uses the local Supabase stack, never production.

```sh
npx supabase status --local      # the local stack must be running
npm run build
PORT=3418 npm run serve          # serves out/ at http://localhost:3418
```

1. Open **http://localhost:3418/signup**.
2. Register with **listening-check@example.test**, which is already invited in the *local*
   database, and any password you choose.
3. Finish the four onboarding steps.
4. On the dashboard, **Start lesson** opens Unit 0 lesson 1, "The German Alphabet and Spelling
   Your Name" (URL `http://localhost:3418/learn?lesson=…`).
5. The numbers grid is in the next lesson, "Numbers 0-20 and Your Phone Number". Open it from Learn
   → Unit 0.

### 3. Procedure

Do the steps in this order. Write ✓ / ✗ (with what you heard) / ? in the tables, and write any
problem under "Findings" with the step number.

1. **Missing-voice behaviour.** Do this before adding a voice, or in a browser without one.
   - Open the alphabet lesson.
   - Expected: the tiles and Play all are disabled and the note reads *"No German voice is
     installed on this device, so audio is turned off rather than played in another language. …"*.
   - Nothing must play in English.
   - Already observed on this PC on 26 Dec in Chrome and Edge; repeat to confirm.
2. **Letters, Normal.** Tap each of the 30 tiles once. Compare with the "Expected name" and IPA
   columns, and with the references in step 4.
3. **Letters, Slow.** Select Slow and repeat. The voice must say the same thing, only slower.
4. **References.** For any doubtful letter, compare with an authoritative German source:
   - *Duden – Das Aussprachewörterbuch* (Duden volume 6), the standard reference for German
     pronunciation;
   - the online dictionaries of Duden (duden.de) and the DWDS (dwds.de). Look up the letter name
     ("Eszett", "Ypsilon", "Jot"/"Jott", "Zett", "Vau"); where a recording or IPA is shown, compare it
     with the app.
   - A German teacher's or native speaker's judgement settles disagreements.
5. **Play all and Stop.**
   - Press **Play all letters**. Expected: A → ß in order, one at a time, the playing tile
     highlighted, and a short clear gap between letters.
   - Press **Stop** mid-way. Expected: silence at once, highlight cleared, no further letters.
6. **Rapid clicks.** Tap five different tiles as fast as you can. Expected: no overlapping voices
   and no queue of five letters. Only the last tile tapped is heard (earlier ones are cut off).
7. **Navigation cancels audio.** Start Play all, then leave the lesson (Back to curriculum or a
   navigation link). Expected: audio stops immediately and nothing more is spoken on the next page.
8. **Numbers 0–20.**
   - Repeat steps 2, 3, 5 and 6 in the numbers lesson.
   - Listen especially for *sechzehn*, *siebzehn*, *zwölf* and *fünf* (see the Numbers section below).
9. **Spelled transcripts.** See "Spelled transcripts and dialogues" below.

**If a letter or number is wrong:**
1. Change only its spoken text in `src/lib/speech.js` (for example a carrier phrase). Never change
   the displayed character.
2. Run `npx vitest run tests/unit/speech.test.js tests/unit/alphabet-matrix.test.js`.
3. Rebuild, and listen again to that item on every voice already checked.
4. Record the change and the retest in the Findings table.

### Findings

| Step | Item | Voice | What was heard | Action | Retest |
|---|---|---|---|---|---|
| | | | | | |

## Letters

Expected pronunciation is the standard German letter name. IPA is given for reference.

| # | Letter | App sends | Expected name | IPA | Risk to listen for | Device 1 | Device 2 | Device 3 |
|---|---|---|---|---|---|---|---|---|
| 1 | A | "A" | a | [aː] | Long vowel; may be read as a short article "a" | | | |
| 2 | B | "Be" | be | [beː] | | | | |
| 3 | C | "Ze" | ce | [t͡seː] | Must start with *ts*, not English *s* or *k* | | | |
| 4 | D | "De" | de | [deː] | | | | |
| 5 | E | "E" | e | [eː] | **Vowel:** a single letter may be skipped or read oddly; must be a long closed *ee* sound | | | |
| 6 | F | "Eff" | ef | [ɛf] | | | | |
| 7 | G | "Ge" | ge | [ɡeː] | Hard *g*, never English *jee* | | | |
| 8 | H | "Ha" | ha | [haː] | | | | |
| 9 | I | "I" | i | [iː] | **Vowel:** must not be English *eye* | | | |
| 10 | J | "Jott" | jot | [jɔt] | **J:** *yot*, never English *jay* | | | |
| 11 | K | "Ka" | ka | [kaː] | | | | |
| 12 | L | "Ell" | el | [ɛl] | | | | |
| 13 | M | "Emm" | em | [ɛm] | | | | |
| 14 | N | "Enn" | en | [ɛn] | | | | |
| 15 | O | "O" | o | [oː] | **Vowel:** long, closed *o* | | | |
| 16 | P | "Pe" | pe | [peː] | | | | |
| 17 | Q | "Ku" | ku | [kuː] | | | | |
| 18 | R | "Err" | er | [ɛʁ] | German *r*, not English *ar* | | | |
| 19 | S | "Ess" | es | [ɛs] | | | | |
| 20 | T | "Te" | te | [teː] | | | | |
| 21 | U | "U" | u | [uː] | **Vowel:** must not be English *you* | | | |
| 22 | V | "Fau" | vau | [faʊ̯] | **V:** starts with *f* | | | |
| 23 | W | "We" | we | [veː] | **W:** starts with English *v*, never *double-u* | | | |
| 24 | X | "Ix" | ix | [ɪks] | | | | |
| 25 | Y | "Ypsilon" | Ypsilon | [ˈʏpsilɔn] | **Y:** stress on the first syllable, rounded *ü*-like start | | | |
| 26 | Z | "Zett" | zet | [t͡sɛt] | **Z:** starts with *ts* | | | |
| 27 | Ä | "Ä" | ä | [ɛː] | **Umlaut:** must not be read as "A" or as "A Umlaut" | | | |
| 28 | Ö | "Ö" | ö | [øː] | **Umlaut:** rounded lips; not "O" | | | |
| 29 | Ü | "Ü" | ü | [yː] | **Umlaut:** rounded lips; not "U" | | | |
| 30 | ß | "Eszett" | Eszett | [ɛsˈt͡sɛt] | **Eszett:** stress on the second syllable; one word | | | |

If a voice mispronounces a vowel or umlaut, the fix is to change that letter's spoken text in
`src/lib/speech.js`, for example to a carrier phrase, and test again. Or switch to recorded audio
(see below). Do not change the displayed letter.

## Numbers 0–20 (lesson "Numbers 0-20 and Your Phone Number")

Check: null, eins, zwei, drei, vier, fünf, sechs, sieben, acht, neun, zehn, elf, zwölf, dreizehn,
vierzehn, fünfzehn, sechzehn, siebzehn, achtzehn, neunzehn, zwanzig. Listen especially for:
- *sechzehn*: [ˈzɛçt͡seːn], without the *s* of *sechs*;
- *siebzehn*: [ˈziːpt͡seːn];
- *zwölf* and *fünf*: the umlauts.

## Spelled transcripts and dialogues

Play the reception-desk dialogue ("S. C. H. A-Umlaut. F. E. R.") and the listening item
"Ge. Jott. We." Check that the pauses between letters are clear and that "A-Umlaut" is said as
two words.

## Environments checked so far

| Date | Device / OS | Browser | German voices offered | Result |
|---|---|---|---|---|
| 26 Dec 2026 | Windows 11 Pro (build 26300), development PC | Chrome 159.0.8154.108 (headless and visible window) | **None.** Only Microsoft David, Zira and Mark (en-US) | No German voice. The app disabled the audio controls and showed its note, as designed. **Nothing could be heard.** |
| 26 Dec 2026 | same | Edge 159.0.4402.78 (headless and visible window) | **None** (same three en-US voices) | Same as above |
| 26 Dec 2026 | same | Playwright Chromium (E2E) | None | Real-engine E2E test confirms the honest "no German voice" note |
| 27 Dec 2026 | same (rechecked: Windows speech registry and language list) | n/a | **None installed** (David, Mark, Zira en-US only; language list en-US only) | Setup instructions added above. **Still nothing heard** |

Not checked: macOS Safari/Chrome, iOS Safari, Android Chrome, Windows with a German language pack,
and any online (network) voices. Online voices such as Google's or Microsoft's "Natural" voices did
not appear in these automated browser profiles, so their availability is unknown.

## If speech synthesis is not reliable enough

Browser voices vary by device. Some devices, like the one above, have no German voice, which
leaves those learners without letter audio. The robust alternative is a small set of recorded
files: 30 letters, 0–20, and the two spelled examples, about 55 short clips. Options, all without
paid services:

1. **Record a German teacher or native speaker** (best quality, no licensing doubt). Get written
   permission for use in the app.
2. **An open-source offline TTS voice** with a permissive licence, generated once at build time and
   shipped as files. Example: the Thorsten-Voice German models for the Piper engine. **Check the
   licence of the specific model file before use** and record it in the repository.
3. **Freely licensed recordings** (for example from Wikimedia Commons). Many require attribution
   (CC BY / CC BY-SA). Keep the licence and attribution next to each file.

Suggested design (not implemented):
- Add an optional `audio` path per item in `GERMAN_ALPHABET` and `GERMAN_NUMBERS_0_20`.
- `AudioMatrix` plays the file when present, through one shared `<audio>` element, so the
  no-overlap, highlighting, Play all and Stop behaviour stays the same.
- It falls back to the German speech engine only when no file exists.
- Keep the files under `public/audio/` so the service worker can cache them. The existing CSP
  (`media-src 'self'`) already allows them.
