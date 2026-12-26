import { describe, it, expect, beforeAll } from "vitest";
import { adminClient, hasTestCredentials } from "./helpers";

// Regression guard for the December 2026 language audit
// (docs/INSTRUCTIONAL_QUALITY_AUDIT_2026-12-26.md, migration 00049). These
// assert the seeded curriculum no longer teaches the confirmed errors. Passing
// them does not prove the German is correct everywhere -- see the audit's
// native-speaker review list.
describe.skipIf(!hasTestCredentials())("Curriculum language accuracy (00049, 00050)", () => {
  const admin = adminClient();
  let text;
  let patterns;
  let exercises;

  beforeAll(async () => {
    const [{ data: gp, error: e1 }, { data: ex, error: e2 }, { data: voc, error: e3 }, { data: aq, error: e4 }] = await Promise.all([
      admin.from("grammar_patterns").select("code, description, example_de, example_en"),
      admin.from("exercises").select("id, prompt, prompt_en, type, stage, content, correct_answer, explanation, lesson_id, sort_order"),
      admin.from("vocabulary").select("german_word, english_meaning, example_sentence_de, example_sentence_en").eq("is_custom", false),
      admin.from("assessment_questions").select("prompt, prompt_en, content, correct_answer"),
    ]);
    for (const e of [e1, e2, e3, e4]) if (e) throw e;
    patterns = Object.fromEntries(gp.map((p) => [p.code, p]));
    exercises = ex;
    text = JSON.stringify([gp, ex, voc, aq]);
  });

  it("GP2 teaches the sprechen stem change", () => {
    expect(patterns.GP2.description).not.toMatch(/conjugate regularly/i);
    for (const form of ["du sprichst", "er/sie/es spricht", "ihr sprecht"]) expect(patterns.GP2.description).toContain(form);
  });

  it("GP9 distinguishes possessor stem from possessed-noun ending", () => {
    expect(patterns.GP9.description).not.toMatch(/not with the owner/i);
    expect(patterns.GP9.description).toMatch(/stem shows the owner/i);
  });

  it("removes absolute claims about names, professions and mögen", () => {
    expect(text).not.toContain("never a form of \\\"sein\\\"");
    expect(patterns.GP13.description).not.toMatch(/never/i);
    expect(patterns.GP16.description).not.toMatch(/never/i);
    expect(text).not.toContain('not \\"Ich mag lesen.\\"');
  });

  it("never puts a comma after Mit freundlichen Grüßen", () => {
    expect(text).not.toMatch(/Mit freundlichen Grüßen,/);
  });

  it("capitalizes number nouns in examples", () => {
    expect(text).not.toContain("mit einer drei");
  });

  it("does not present digit-by-digit telephone reading as the only norm", () => {
    expect(text).not.toContain("the normal German convention");
    expect(text).not.toContain("phone numbers are read one digit at a time");
  });

  it("uses the interactive alphabet and accepts Eszett", () => {
    const alphabet = exercises.find((e) => e.prompt === "The German alphabet, umlauts and ß");
    expect(alphabet.content.interactive).toEqual({ kind: "alphabet_matrix" });
    expect(alphabet.content.audio_text).toBeUndefined();
    expect(alphabet.content.body).not.toMatch(/\(fow\)|\(airr\)/);
    expect(alphabet.content.body).toContain("Eszett");
    const strasse = exercises.find((e) => e.prompt === 'Das Wort "Straße" wird mit einem ___ geschrieben.');
    expect(strasse.correct_answer.accepted).toEqual(expect.arrayContaining(["Eszett", "scharfen S"]));
  });

  it("keeps both valid Müller spellings", () => {
    expect(text).toContain("M-Ü-L-L-E-R");
    expect(text).toContain("M-Ü-doppel-L-E-R");
  });

  it("orders the alphabet lesson Learn → Example → Practice → Your turn → Check", () => {
    const lessonId = exercises.find((e) => e.prompt === "The German alphabet, umlauts and ß").lesson_id;
    const order = ["teach", "demonstrate", "guided_practice", "independent_practice", "assessment"];
    // The vocabulary card intro (flashcard_set, stage teach) intentionally follows the worked example.
    const stages = exercises.filter((e) => e.lesson_id === lessonId && e.type !== "flashcard_set").sort((a, b) => a.sort_order - b.sort_order).map((e) => e.stage);
    expect(stages.map((s) => order.indexOf(s))).toEqual([...stages.map((s) => order.indexOf(s))].sort((a, b) => a - b));
    expect(new Set(stages)).toEqual(new Set(order));
  });

  it("uses the corrected prompt wording (00050) without duplicating exercises", () => {
    expect(text).not.toContain("Komplettiere");
    expect(text).not.toContain("im Englischen Alphabet");
    expect(exercises.some((e) => e.prompt === "Welcher Buchstabe hat KEINE Entsprechung im englischen Alphabet?")).toBe(true);
    expect(exercises.filter((e) => e.prompt.startsWith("Ergänze: ")).length).toBeGreaterThan(0);
    const keys = exercises.map((e) => [e.lesson_id, e.type, e.prompt].join("|"));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("teaches heiße as the standard spelling and only accepts heisse", () => {
    const anna = exercises.find((e) => e.prompt === "Ergänze: Ich ___ Anna.");
    expect(anna.correct_answer.accepted[0]).toBe("heiße");
    expect(text).toContain("The standard spelling in Germany and Austria is");
    expect(text).not.toContain("Without a ß key you can type");
  });

  it("models sich um eine Stelle bewerben and explains für", () => {
    expect(text).not.toMatch(/bewerbe mich (gern )?für (die|eine|diese) Stelle|mich für eine Stelle in Ihrer Firma bewerben/);
    expect(text).toContain("Ich bewerbe mich um die Stelle");
    expect(text).not.toContain("is the standard way to say what job");
  });

  it("keeps Krankenschwester as the everyday word and names the official title", () => {
    expect(text).toContain("Pflegefachfrau / Pflegefachmann");
    expect(text).toContain("Ich bin Krankenschwester");
  });
});
