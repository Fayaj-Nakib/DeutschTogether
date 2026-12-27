import { describe, it, expect } from "vitest";
import { GERMAN_ALPHABET, GERMAN_NUMBERS_0_20, pickGermanVoice } from "@/lib/speech";

describe("German alphabet data", () => {
  it("has exactly the 30 characters A-Z, Ä, Ö, Ü, ß in order", () => {
    const expected = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ", "Ä", "Ö", "Ü", "ß"];
    expect(GERMAN_ALPHABET.map((l) => l.char)).toEqual(expected);
  });

  it("speaks spelled-out German letter names, never the bare character for ambiguous letters", () => {
    const speech = Object.fromEntries(GERMAN_ALPHABET.map((l) => [l.char, l.speech]));
    expect(speech).toMatchObject({
      C: "Ze", G: "Ge", H: "Ha", J: "Jott", Q: "Ku", V: "Fau", W: "We", Y: "Ypsilon", Z: "Zett", ß: "Eszett",
    });
    // ß is taught by its name, not as "ss".
    expect(speech["ß"]).not.toMatch(/^s+$/i);
  });

  it("has number words 0-20 including irregular sechzehn/siebzehn", () => {
    expect(GERMAN_NUMBERS_0_20).toHaveLength(21);
    expect(GERMAN_NUMBERS_0_20[16].word).toBe("sechzehn");
    expect(GERMAN_NUMBERS_0_20[17].word).toBe("siebzehn");
  });
});

describe("pickGermanVoice", () => {
  const en = { lang: "en-US", name: "Samantha", localService: true, default: true };
  it("never falls back to a non-German voice", () => {
    expect(pickGermanVoice([en, { lang: "fr-FR", name: "Amélie" }])).toBeNull();
    expect(pickGermanVoice([])).toBeNull();
  });
  it("prefers de-DE local voices, then other German locales", () => {
    const at = { lang: "de-AT", name: "Austria", localService: true };
    const deNet = { lang: "de-DE", name: "Google Deutsch", localService: false };
    const deLocal = { lang: "de_DE", name: "Anna", localService: true };
    expect(pickGermanVoice([en, at, deNet, deLocal]).name).toBe("Anna");
    expect(pickGermanVoice([en, at]).name).toBe("Austria");
  });
  it("does not match languages that merely start with the letters de", () => {
    expect(pickGermanVoice([{ lang: "dev-XX", name: "odd" }])).toBeNull();
  });
});
