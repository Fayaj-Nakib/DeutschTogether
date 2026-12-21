import { z } from "zod";

export const signUpSchema = z
  .object({
    displayName: z.string().trim().min(1, "Please enter a display name").max(60),
    email: z.string().trim().email("Enter a valid email address"),
    password: z.string().min(8, "Password must be at least 8 characters"),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
});

export const resetPasswordSchema = z
  .object({
    password: z.string().min(8, "Password must be at least 8 characters"),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password"),
    newPassword: z.string().min(8, "Password must be at least 8 characters"),
    confirmNewPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmNewPassword, {
    message: "Passwords do not match",
    path: ["confirmNewPassword"],
  });

export const changeEmailSchema = z.object({
  newEmail: z.string().trim().email("Enter a valid email address"),
  currentPassword: z.string().min(1, "Enter your current password"),
});

export const CEFR_LEVELS = ["A1", "A2", "B1", "B2"];
export const EXPLANATION_LANGUAGES = ["en", "de"];

export const onboardingSchema = z.object({
  displayName: z.string().trim().min(1).max(60),
  currentLevel: z.enum(CEFR_LEVELS),
  targetLevel: z.enum(CEFR_LEVELS),
  learningGoals: z.array(z.string().trim().min(1)).max(10).default([]),
  availableMinutesPerDay: z.coerce.number().int().min(5).max(240),
  preferredStudyDays: z.array(z.coerce.number().int().min(0).max(6)).min(1, "Pick at least one day"),
  preferredExplanationLanguage: z.enum(EXPLANATION_LANGUAGES),
  timezone: z.string().trim().min(1),
  // No startDate here: learner_preferences.start_date (00002_identity.sql)
  // has its own `default current_date` and nothing downstream ever reads
  // it back -- the field used to ask every new learner to confirm
  // today's date for no actual purpose. Removed from the onboarding
  // wizard entirely (2026-12-21 redesign) rather than kept as unnecessary
  // friction in a complete beginner's first five minutes in the app.
});

export const profileSettingsSchema = z.object({
  displayName: z.string().trim().min(1).max(60),
  bio: z.string().trim().max(280).optional().or(z.literal("")),
  timezone: z.string().trim().min(1),
  preferredExplanationLanguage: z.enum(EXPLANATION_LANGUAGES),
});

export const preferencesSchema = z.object({
  currentLevel: z.enum(CEFR_LEVELS),
  targetLevel: z.enum(CEFR_LEVELS),
  learningGoals: z.array(z.string().trim().min(1)).max(10),
  availableMinutesPerDay: z.coerce.number().int().min(5).max(240),
  preferredStudyDays: z.array(z.coerce.number().int().min(0).max(6)).min(1),
});

export const createGroupSchema = z.object({
  name: z.string().trim().min(1, "Group name is required").max(80),
  description: z.string().trim().max(500).optional().or(z.literal("")),
});

export const inviteMemberSchema = z.object({
  email: z.string().trim().email("Enter a valid email address").optional().or(z.literal("")),
});

export const createSessionSchema = z.object({
  scheduledAt: z.string().trim().min(1, "Pick a date and time"),
  durationMinutes: z.coerce.number().int().min(15).max(120).default(45),
  topic: z.string().trim().max(200).optional().or(z.literal("")),
});

export const sessionFeedbackSchema = z.object({
  rating: z.coerce.number().int().min(1).max(5),
  comments: z.string().trim().max(1000).optional().or(z.literal("")),
});

export const reportSchema = z.object({
  reason: z.string().trim().min(1, "Please describe the issue briefly").max(120),
  description: z.string().trim().max(1000).optional().or(z.literal("")),
});

export const userFeedbackSchema = z.object({
  category: z.enum(["bug", "idea", "content", "general"]),
  message: z.string().trim().min(1, "Please write a message").max(2000),
});

export const customVocabularySchema = z.object({
  germanWord: z.string().trim().min(1).max(100),
  // The form sends "" (not omitted/null) when left blank -- the common
  // case for non-nouns (verbs, adjectives) which have no article. Found
  // during the beta-readiness audit: without .or(z.literal("")) every
  // custom-word save without an article failed validation outright.
  article: z.enum(["der", "die", "das"]).optional().or(z.literal("")),
  pluralForm: z.string().trim().max(100).optional().or(z.literal("")),
  englishMeaning: z.string().trim().min(1).max(200),
  exampleSentenceDe: z.string().trim().max(300).optional().or(z.literal("")),
  exampleSentenceEn: z.string().trim().max(300).optional().or(z.literal("")),
});
