import { z } from 'zod';

export const coachDashboardSectionsSchema = z.object({
  dailyInsights: z.array(z.string()).min(1).max(6),
  weeklySummary: z.object({
    stats: z
      .array(
        z.object({
          label: z.string(),
          value: z.string(),
        })
      )
      .min(1)
      .max(8),
    narrative: z.string().min(10).max(600),
  }),
  coachingRecommendations: z.array(z.string()).min(1).max(6),
  streakAnalysis: z.array(z.string()).min(1).max(4),
  ecoIntelligence: z.array(z.string()).min(1).max(5),
  smartWorkoutRecommendations: z.array(z.string()).min(1).max(5),
  behaviorAnalysis: z.array(z.string()).min(1).max(5),
});

export type CoachDashboardSections = z.infer<typeof coachDashboardSectionsSchema>;

export const postWorkoutInsightSchema = z.object({
  headline: z.string().min(10).max(200),
  insight: z.string().min(20).max(500),
  ecoNote: z.string().min(10).max(300).optional(),
});

export type PostWorkoutInsight = z.infer<typeof postWorkoutInsightSchema>;

export const aiRefreshSchema = z.object({
  force: z.boolean().optional(),
});

export const aiPersonalitySchema = z.enum([
  'supportive',
  'intense_trainer',
  'intense',
  'calm_recovery',
  'calm',
  'eco_mentor',
  'eco',
  'motivational',
]);

export const createChatSessionSchema = z.object({
  personality: aiPersonalitySchema.optional(),
  goal: z.string().max(80).optional(),
  title: z.string().max(120).optional(),
});

export const sendChatMessageSchema = z.object({
  message: z.string().min(1).max(2000),
  stream: z.boolean().optional(),
});

export const chatSuggestionsQuerySchema = z.object({
  personality: aiPersonalitySchema.optional(),
});
