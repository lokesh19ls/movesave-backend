import { buildUserCoachAnalytics, type UserCoachAnalytics } from './ai-analytics.service';

export type AiPersonality =
  | 'supportive'
  | 'intense_trainer'
  | 'calm_recovery'
  | 'eco_mentor'
  | 'motivational';

export type FatigueTrend = 'low' | 'moderate' | 'high';

export interface AiCoachContext extends UserCoachAnalytics {
  consistencyScore: number;
  recoveryScore: number;
  fatigueTrend: FatigueTrend;
  habitStability: number;
  goalProgress: number;
  paceImprovementPercent: number | null;
  workoutAdherence: number;
  streakStrength: number;
  avgSessionMinutes: number;
  goal?: string | null;
}

export async function buildAiCoachContext(
  userIdOrHandle: string,
  goal?: string | null
): Promise<AiCoachContext | null> {
  const analytics = await buildUserCoachAnalytics(userIdOrHandle);
  if (!analytics) return null;

  const consistencyScore = Math.min(
    100,
    Math.round(
      analytics.activeDaysThisWeek * 14 +
        Math.max(0, analytics.consistencyChangePercent) * 0.4 +
        analytics.streakDays * 3
    )
  );

  let recoveryScore = 72;
  if (analytics.intenseWorkoutYesterday) recoveryScore -= 22;
  if (analytics.daysSinceLastWorkout != null && analytics.daysSinceLastWorkout >= 3) {
    recoveryScore += 12;
  }
  if (analytics.weeklyWorkouts >= 6) recoveryScore -= 15;
  recoveryScore = Math.max(15, Math.min(95, recoveryScore));

  let fatigueTrend: FatigueTrend = 'low';
  if (analytics.intenseWorkoutYesterday && analytics.weeklyWorkouts >= 4) {
    fatigueTrend = 'high';
  } else if (analytics.weeklyWorkouts >= 5 || analytics.activeDaysThisWeek >= 5) {
    fatigueTrend = 'moderate';
  }

  const habitStability = Math.min(
    100,
    Math.round(
      (analytics.activeDaysThisWeek / 7) * 50 +
        (analytics.streakDays / Math.max(analytics.longestStreakDays, 1)) * 30 +
        (analytics.consistencyTrend === 'Improving' ? 20 : analytics.consistencyTrend === 'Stable' ? 10 : 0)
    )
  );

  const workoutAdherence = Math.min(
    100,
    Math.round((analytics.weeklyWorkouts / 5) * 100)
  );

  const streakStrength = Math.min(
    100,
    Math.round(analytics.streakDays * 12 + analytics.longestStreakDays * 2)
  );

  const goalProgress = Math.min(
    100,
    Math.round(
      workoutAdherence * 0.4 +
        consistencyScore * 0.3 +
        (analytics.monthlyDistanceKm > 20 ? 30 : analytics.monthlyDistanceKm * 1.5)
    )
  );

  const avgSessionMinutes =
    analytics.weeklyWorkouts > 0
      ? Math.round(
          (analytics.weeklyCalories > 0 ? analytics.avgActiveDurationMin : analytics.avgActiveDurationMin) ||
            analytics.avgActiveDurationMin
        )
      : 0;

  return {
    ...analytics,
    consistencyScore,
    recoveryScore,
    fatigueTrend,
    habitStability,
    goalProgress,
    paceImprovementPercent: analytics.paceTrendPercent,
    workoutAdherence,
    streakStrength,
    avgSessionMinutes: analytics.avgActiveDurationMin,
    goal: goal ?? null,
  };
}

export const PERSONALITY_LABELS: Record<AiPersonality, string> = {
  supportive: 'Supportive Coach',
  intense_trainer: 'Intense Trainer',
  calm_recovery: 'Calm Recovery Coach',
  eco_mentor: 'Eco Mentor',
  motivational: 'Motivational Coach',
};

export function normalizePersonalityId(id: string | undefined | null): AiPersonality {
  const map: Record<string, AiPersonality> = {
    supportive: 'supportive',
    intense_trainer: 'intense_trainer',
    intense: 'intense_trainer',
    calm_recovery: 'calm_recovery',
    calm: 'calm_recovery',
    eco_mentor: 'eco_mentor',
    eco: 'eco_mentor',
    motivational: 'motivational',
  };
  if (!id) return 'supportive';
  return map[id] ?? 'supportive';
}

export function personalityToneGuide(personality: string): string {
  const id = normalizePersonalityId(personality);
  switch (id) {
    case 'intense_trainer':
      return 'Direct, challenging, performance-focused. Push actionable intensity adjustments with data.';
    case 'calm_recovery':
      return 'Calm, restorative, mindful. Prioritize recovery, sleep, gentle movement, and fatigue awareness.';
    case 'eco_mentor':
      return 'Lead with sustainability, CO₂ impact, money saved, and active transport choices. Tie fitness to planet health.';
    case 'motivational':
      return 'Energetic and forward-looking, but NEVER generic. Anchor every encouragement to specific user metrics.';
    default:
      return 'Warm, supportive, and encouraging while staying analytical and specific.';
  }
}
