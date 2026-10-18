import { z } from 'zod';

/** Compact analytics context from Flutter MoveAI — aggregates only. */
export const moveAiContextSchema = z
  .record(z.unknown())
  .refine((obj) => Object.keys(obj).length <= 80, {
    message: 'context too large',
  });

const SUPPORTED_LANGUAGES = ['en', 'ta', 'te', 'kn', 'hi', 'ml'] as const;

export const moveAiLanguageSchema = z
  .string()
  .trim()
  .toLowerCase()
  .transform((v) => v.split('-')[0] ?? 'en')
  .pipe(z.enum(SUPPORTED_LANGUAGES).catch('en'));

export const moveAiInsightBodySchema = z.object({
  context: moveAiContextSchema,
  language: moveAiLanguageSchema.default('en'),
});

export const moveAiChatBodySchema = z.object({
  message: z.string().trim().min(1).max(2000),
  context: moveAiContextSchema,
  language: moveAiLanguageSchema.default('en'),
});

export const moveAiExplainProjectionBodySchema = z.object({
  context: moveAiContextSchema,
  language: moveAiLanguageSchema.default('en'),
});

export const moveAiSummaryBodySchema = z.object({
  period: z.enum(['weekly', 'monthly']),
  context: moveAiContextSchema,
  language: moveAiLanguageSchema.default('en'),
});

export const moveAiAcceptGoalBodySchema = z.object({
  weekStart: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'weekStart must be YYYY-MM-DD'),
  weeklySteps: z.number().int().min(0).max(500_000),
  workouts: z.number().int().min(0).max(50),
  weeklyKm: z.number().min(0).max(2000),
});

const moveStressHistoryItemSchema = z.object({
  role: z.enum(['user', 'assistant']),
  text: z.string().trim().min(1).max(2000),
});

/** Finished on-device MoveStress review. Phone-use totals stay on the device. */
export const moveStressNarrateBodySchema = z.object({
  language: moveAiLanguageSchema.default('en'),
  localScript: z.string().trim().min(1).max(8000),
  context: moveAiContextSchema,
});

export const moveStressChatBodySchema = z.object({
  language: moveAiLanguageSchema.default('en'),
  message: z.string().trim().min(1).max(2000),
  history: z.array(moveStressHistoryItemSchema).max(8).default([]),
  context: moveAiContextSchema,
});

export type MoveStressNarrateBody = z.infer<typeof moveStressNarrateBodySchema>;
export type MoveStressChatBody = z.infer<typeof moveStressChatBodySchema>;

export type MoveAiInsightBody = z.infer<typeof moveAiInsightBodySchema>;
export type MoveAiChatBody = z.infer<typeof moveAiChatBodySchema>;
export type MoveAiExplainProjectionBody = z.infer<typeof moveAiExplainProjectionBodySchema>;
export type MoveAiSummaryBody = z.infer<typeof moveAiSummaryBodySchema>;
export type MoveAiAcceptGoalBody = z.infer<typeof moveAiAcceptGoalBodySchema>;
