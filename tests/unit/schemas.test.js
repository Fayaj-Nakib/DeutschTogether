import { describe, it, expect } from "vitest";
import { customVocabularySchema, onboardingSchema, inviteMemberSchema } from "@/lib/validation/schemas";

describe("customVocabularySchema", () => {
  // Regression test: found during the beta-readiness audit. The form
  // sends "" for a blank, optional article -- the normal case for verbs
  // and adjectives, which have no article at all.
  it("accepts a blank article (verbs/adjectives have none)", () => {
    const result = customVocabularySchema.safeParse({
      germanWord: "laufen",
      article: "",
      englishMeaning: "to run",
    });
    expect(result.success).toBe(true);
  });

  it("accepts a valid article", () => {
    const result = customVocabularySchema.safeParse({
      germanWord: "Hund",
      article: "der",
      englishMeaning: "dog",
    });
    expect(result.success).toBe(true);
  });

  it("rejects a bogus article value", () => {
    const result = customVocabularySchema.safeParse({
      germanWord: "Hund",
      article: "le",
      englishMeaning: "dog",
    });
    expect(result.success).toBe(false);
  });

  it("rejects a missing required field", () => {
    const result = customVocabularySchema.safeParse({ germanWord: "", englishMeaning: "dog" });
    expect(result.success).toBe(false);
  });
});

describe("onboardingSchema", () => {
  it("requires at least one preferred study day", () => {
    const result = onboardingSchema.safeParse({
      displayName: "Fayaj",
      currentLevel: "A1",
      targetLevel: "A2",
      learningGoals: [],
      availableMinutesPerDay: 30,
      preferredStudyDays: [],
      preferredExplanationLanguage: "en",
      timezone: "Asia/Dhaka",
      startDate: "2027-01-08",
    });
    expect(result.success).toBe(false);
  });

  it("accepts a complete, valid onboarding submission", () => {
    const result = onboardingSchema.safeParse({
      displayName: "Fayaj",
      currentLevel: "A1",
      targetLevel: "B1",
      learningGoals: ["travel"],
      availableMinutesPerDay: 45,
      preferredStudyDays: [0, 2, 4, 5],
      preferredExplanationLanguage: "en",
      timezone: "Asia/Dhaka",
      startDate: "2027-01-08",
    });
    expect(result.success).toBe(true);
  });
});

describe("inviteMemberSchema", () => {
  it("accepts a blank email (invites are usable without one)", () => {
    expect(inviteMemberSchema.safeParse({ email: "" }).success).toBe(true);
  });

  it("rejects a malformed email", () => {
    expect(inviteMemberSchema.safeParse({ email: "not-an-email" }).success).toBe(false);
  });
});
