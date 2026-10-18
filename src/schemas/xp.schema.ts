import { z } from 'zod';

export const awardXpSchema = z.object({
  activityId: z.string().min(1),
  type: z.string(),
  distanceKm: z.number().min(0).default(0),
  steps: z.number().int().min(0).default(0),
  calories: z.number().min(0).default(0),
  durationMin: z.number().int().min(0).default(0),
  moneySaved: z.number().min(0).default(0),
});

export const equipRewardSchema = z.object({
  equippedReward: z.string().optional(),
  rewardId: z.string().optional(),
}).refine((d) => d.rewardId ?? d.equippedReward, {
  message: 'rewardId or equippedReward is required',
});

export const leaderboardQuerySchema = z.object({
  period: z.enum(['weekly', 'monthly', 'all']).default('weekly'),
});

export type AwardXpInput = z.infer<typeof awardXpSchema>;
