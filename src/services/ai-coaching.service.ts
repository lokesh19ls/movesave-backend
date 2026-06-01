import { AiInsightType, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { generateGeminiJson, isGeminiConfigured } from '../lib/gemini';
import {
  buildUserCoachAnalytics,
  type UserCoachAnalytics,
} from './ai-analytics.service';
import {
  coachDashboardSectionsSchema,
  postWorkoutInsightSchema,
  type CoachDashboardSections,
  type PostWorkoutInsight,
} from '../schemas/ai.schema';

const COACH_SYSTEM_PROMPT = `You are an elite AI fitness and sustainability coach inside the MoveSave app.
Analyze the user's real workout analytics JSON and produce advanced, data-driven coaching.
Tone: premium, emotionally engaging, intelligent, concise, human-like, futuristic.
NEVER use generic phrases like "Great job!", "Keep going!", or vague motivation.
Every sentence must reference specific numbers, trends, habits, or patterns from the data.
Combine fitness performance with environmental impact (CO₂, money saved).
Return ONLY valid JSON matching the requested schema.`;

const DASHBOARD_TTL_HOURS = 12;
const POST_WORKOUT_TTL_HOURS = 72;

async function resolveInternalUserId(userIdOrHandle: string): Promise<string | null> {
  const user = await prisma.user.findFirst({
    where: { OR: [{ id: userIdOrHandle }, { userId: userIdOrHandle }] },
    select: { id: true },
  });
  return user?.id ?? null;
}

function hoursFromNow(h: number): Date {
  return new Date(Date.now() + h * 3600000);
}

async function getValidCachedDashboard(userId: string) {
  return prisma.aiInsight.findFirst({
    where: {
      userId,
      type: AiInsightType.coach_dashboard,
      expiresAt: { gt: new Date() },
    },
    orderBy: { generatedAt: 'desc' },
  });
}

async function saveInsight(
  userId: string,
  type: AiInsightType,
  insight: string,
  metadata: Prisma.InputJsonValue,
  trigger: string,
  ttlHours: number
) {
  await prisma.aiInsight.deleteMany({
    where: { userId, type, expiresAt: { lt: new Date() } },
  });

  return prisma.aiInsight.create({
    data: {
      userId,
      type,
      insight,
      metadata,
      trigger,
      expiresAt: hoursFromNow(ttlHours),
    },
  });
}

function buildDashboardUserPrompt(analytics: UserCoachAnalytics): string {
  return `Analyze this MoveSave user analytics and return JSON with this exact shape:
{
  "dailyInsights": ["3-5 short rotating insights, each referencing specific data"],
  "weeklySummary": {
    "stats": [{"label":"...","value":"..."}, ... 4-6 items using ${analytics.currencySymbol} for money],
    "narrative": "2-3 sentence weekly AI summary"
  },
  "coachingRecommendations": ["3-5 recovery/goal/weather-aware tips"],
  "streakAnalysis": ["2-3 streak/consistency insights with numbers"],
  "ecoIntelligence": ["3-4 sustainability + money impact insights"],
  "smartWorkoutRecommendations": ["3-4 today/tomorrow workout suggestions"],
  "behaviorAnalysis": ["3-4 pattern insights (time of day, activity mix, pace)"]
}

User analytics:
${JSON.stringify(analytics, null, 2)}`;
}

function buildFallbackDashboard(analytics: UserCoachAnalytics): CoachDashboardSections {
  const { currencySymbol: c } = analytics;
  const distDelta =
    analytics.lastWeekDistanceKm > 0
      ? Math.round(
          ((analytics.weeklyDistanceKm - analytics.lastWeekDistanceKm) /
            analytics.lastWeekDistanceKm) *
            100
        )
      : analytics.weeklyDistanceKm > 0
        ? 100
        : 0;

  const paceNote =
    analytics.paceTrendPercent != null && analytics.paceTrendPercent > 0
      ? `Your pace improved about ${analytics.paceTrendPercent}% versus last week.`
      : analytics.avgPaceMinPerKm != null
        ? `Your average pace is ${analytics.avgPaceMinPerKm} min/km this week.`
        : 'Add a few tracked outdoor sessions to unlock pace intelligence.';

  return {
    dailyInsights: [
      analytics.consistencyTrend === 'Improving'
        ? `Workout consistency is ${analytics.consistencyChangePercent}% stronger than last week (${analytics.weeklyWorkouts} sessions).`
        : `You logged ${analytics.weeklyWorkouts} workouts this week across ${analytics.activeDaysThisWeek} active days.`,
      `${analytics.favoriteWorkout.charAt(0).toUpperCase() + analytics.favoriteWorkout.slice(1)} is your dominant activity — ${analytics.workoutTypeBreakdown[analytics.favoriteWorkout] ?? 0} sessions recently.`,
      `You are most active during ${analytics.preferredWorkoutTime.toLowerCase()} hours — align harder sessions there.`,
      analytics.weeklyMoneySaved > 0
        ? `Active transport saved ${c}${analytics.weeklyMoneySaved} this week — enough for a few coffee runs.`
        : `Start a short ${analytics.preferredWorkoutTime.toLowerCase()} walk to begin your savings streak.`,
    ],
    weeklySummary: {
      stats: [
        { label: 'Distance', value: `${analytics.weeklyDistanceKm} km` },
        { label: 'Workouts', value: `${analytics.weeklyWorkouts}` },
        { label: 'Calories', value: `${analytics.weeklyCalories} kcal` },
        { label: 'CO₂ reduced', value: `${analytics.weeklyCo2SavedKg} kg` },
        { label: 'Money saved', value: `${c}${analytics.weeklyMoneySaved}` },
        { label: 'Steps', value: analytics.weeklySteps.toLocaleString() },
      ],
      narrative: `This week you covered ${analytics.weeklyDistanceKm} km (${distDelta >= 0 ? '+' : ''}${distDelta}% vs last week). ${paceNote} Consistency is ${analytics.consistencyTrend.toLowerCase()} with a ${analytics.streakDays}-day streak.`,
    },
    coachingRecommendations: [
      analytics.intenseWorkoutYesterday
        ? 'Yesterday was high load — a lighter recovery walk today may protect endurance gains.'
        : 'Your recovery window looks open — a medium-intensity session fits today.',
      analytics.recentWeatherSummary
        ? `Recent conditions: ${analytics.recentWeatherSummary} — plan outdoor intensity accordingly.`
        : 'Enable weather on workouts for sharper outdoor coaching.',
      analytics.activeChallenges[0]
        ? `Challenge "${analytics.activeChallenges[0].title}" is ${analytics.activeChallenges[0].progressPercent}% complete.`
        : 'Join a monthly challenge to anchor weekly consistency.',
    ],
    streakAnalysis: [
      analytics.streakDays > 0
        ? `You are on a ${analytics.streakDays}-day activity streak${analytics.streakDays >= 3 ? ' 🔥' : ''}.`
        : 'One workout today starts a fresh consistency streak.',
      analytics.activeDaysThisWeek >= analytics.activeDaysLastWeek
        ? `Active days this week (${analytics.activeDaysThisWeek}) match or beat last week (${analytics.activeDaysLastWeek}).`
        : `Active days dipped to ${analytics.activeDaysThisWeek} vs ${analytics.activeDaysLastWeek} last week — two short sessions can rebound rhythm.`,
    ],
    ecoIntelligence: [
      `This month you avoided ~${analytics.co2OffsetCarKmEquivalent} km of typical car emissions.`,
      `Monthly savings: ${c}${analytics.monthlyMoneySaved} by choosing active transport.`,
      analytics.weeklyCo2SavedKg > 0
        ? `${analytics.weeklyCo2SavedKg} kg CO₂ reduced this week through movement.`
        : 'Your next outdoor trip can start measurable CO₂ savings.',
    ],
    smartWorkoutRecommendations: [
      Object.entries(analytics.caloriesPerKmByType).sort((a, b) => b[1] - a[1])[0]
        ? `${Object.entries(analytics.caloriesPerKmByType).sort((a, b) => b[1] - a[1])[0][0]} burns the most calories per km for you recently.`
        : `A ${analytics.favoriteWorkout} session during ${analytics.preferredWorkoutTime.toLowerCase()} hours fits your habit curve.`,
      analytics.daysSinceLastWorkout != null && analytics.daysSinceLastWorkout >= 2
        ? `${analytics.daysSinceLastWorkout} days since your last session — a 20–30 min ${analytics.favoriteWorkout} restores momentum.`
        : `Your last session was ${analytics.lastWorkoutType ?? 'recent'} — stack a complementary activity tomorrow.`,
    ],
    behaviorAnalysis: [
      paceNote,
      `Evening/morning pattern: strongest activity block is ${analytics.preferredWorkoutTime}.`,
      analytics.consistencyTrend === 'Declining'
        ? 'Session frequency softened — shorter, frequent workouts outperform rare long ones.'
        : 'Rhythm is stabilizing — protect it with predictable session times.',
    ],
  };
}

async function generateDashboardSections(
  analytics: UserCoachAnalytics
): Promise<CoachDashboardSections> {
  if (!isGeminiConfigured()) {
    return buildFallbackDashboard(analytics);
  }

  try {
    const raw = await generateGeminiJson<unknown>(
      COACH_SYSTEM_PROMPT,
      buildDashboardUserPrompt(analytics)
    );
    return coachDashboardSectionsSchema.parse(raw);
  } catch (err) {
    console.error('Gemini dashboard generation failed, using fallback:', err);
    return buildFallbackDashboard(analytics);
  }
}

function buildFallbackPostWorkout(
  analytics: UserCoachAnalytics,
  activity: {
    type: string;
    distanceKm: number;
    durationMin: number;
    moneySaved: number;
    co2Saved: number;
  }
): PostWorkoutInsight {
  const c = analytics.currencySymbol;
  const co2Kg = Math.round((activity.co2Saved / 1000) * 10) / 10;
  return {
    headline: `${activity.type} complete: ${activity.distanceKm} km in ${activity.durationMin} min`,
    insight: `Session logged. Weekly total is now ${analytics.weeklyDistanceKm} km across ${analytics.weeklyWorkouts} workouts. Streak: ${analytics.streakDays} days.`,
    ecoNote:
      co2Kg > 0
        ? `This session contributed ~${co2Kg} kg CO₂ savings and ${c}${Math.round(activity.moneySaved)} transport savings.`
        : undefined,
  };
}

export const REFRESH_COOLDOWN_MS = 5 * 60 * 1000;

export class CoachRefreshCooldownError extends Error {
  readonly retryAfterMs: number;
  constructor(retryAfterMs: number) {
    super('Dashboard refresh is on cooldown. Try again in a few minutes or use force: true.');
    this.name = 'CoachRefreshCooldownError';
    this.retryAfterMs = retryAfterMs;
  }
}

async function getRecentDashboardGeneration(userId: string) {
  return prisma.aiInsight.findFirst({
    where: {
      userId,
      type: AiInsightType.coach_dashboard,
      generatedAt: { gt: new Date(Date.now() - REFRESH_COOLDOWN_MS) },
    },
    orderBy: { generatedAt: 'desc' },
  });
}

/** POST /ai/coach/refresh — regenerate; 429 if within cooldown unless force. */
export async function refreshCoachDashboard(userIdOrHandle: string, force = false) {
  const internalId = await resolveInternalUserId(userIdOrHandle);
  if (!internalId) throw new Error('User not found');

  if (!force) {
    const recent = await getRecentDashboardGeneration(internalId);
    if (recent) {
      const elapsed = Date.now() - recent.generatedAt.getTime();
      throw new CoachRefreshCooldownError(Math.max(0, REFRESH_COOLDOWN_MS - elapsed));
    }
  }

  const result = await generateCoachDashboard(userIdOrHandle, 'manual', true);
  return {
    ...result,
    postWorkoutInsight: await getLatestPostWorkoutInsight(internalId),
    geminiEnabled: isGeminiConfigured(),
  };
}

export async function generateCoachDashboard(
  userIdOrHandle: string,
  trigger: string,
  force = false
): Promise<{
  sections: CoachDashboardSections;
  analytics: UserCoachAnalytics;
  generatedAt: string;
  expiresAt: string;
  source: 'gemini' | 'fallback';
  cached: boolean;
}> {
  const internalId = await resolveInternalUserId(userIdOrHandle);
  if (!internalId) throw new Error('User not found');

  const analytics = await buildUserCoachAnalytics(userIdOrHandle);
  if (!analytics) throw new Error('User not found');

  if (!force) {
    const cached = await getValidCachedDashboard(internalId);
    if (cached?.metadata && typeof cached.metadata === 'object') {
      const meta = cached.metadata as { sections?: CoachDashboardSections; source?: string };
      if (meta.sections) {
        return {
          sections: coachDashboardSectionsSchema.parse(meta.sections),
          analytics,
          generatedAt: cached.generatedAt.toISOString(),
          expiresAt: cached.expiresAt.toISOString(),
          source: meta.source === 'gemini' ? 'gemini' : 'fallback',
          cached: true,
        };
      }
    }
  }

  if (!force) {
    const recent = await prisma.aiInsight.findFirst({
      where: {
        userId: internalId,
        type: AiInsightType.coach_dashboard,
        generatedAt: { gt: new Date(Date.now() - REFRESH_COOLDOWN_MS) },
      },
    });
    if (recent?.metadata) {
      const meta = recent.metadata as { sections?: CoachDashboardSections; source?: string };
      if (meta.sections) {
        return {
          sections: coachDashboardSectionsSchema.parse(meta.sections),
          analytics,
          generatedAt: recent.generatedAt.toISOString(),
          expiresAt: recent.expiresAt.toISOString(),
          source: meta.source === 'gemini' ? 'gemini' : 'fallback',
          cached: true,
        };
      }
    }
  }

  const sections = await generateDashboardSections(analytics);
  const source = isGeminiConfigured() ? 'gemini' : 'fallback';
  const headline = sections.dailyInsights[0] ?? sections.weeklySummary.narrative;

  const row = await saveInsight(
    internalId,
    AiInsightType.coach_dashboard,
    headline,
    {
      sections,
      analyticsSnapshot: JSON.parse(JSON.stringify(analytics)),
      source,
    },
    trigger,
    DASHBOARD_TTL_HOURS
  );

  return {
    sections,
    analytics,
    generatedAt: row.generatedAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    source,
    cached: false,
  };
}

export async function getCoachDashboard(userIdOrHandle: string) {
  const internalId = await resolveInternalUserId(userIdOrHandle);
  if (!internalId) return null;

  const cached = await getValidCachedDashboard(internalId);
  if (cached?.metadata && typeof cached.metadata === 'object') {
    const meta = cached.metadata as { sections?: CoachDashboardSections; source?: string };
    if (meta.sections) {
      const analytics = await buildUserCoachAnalytics(userIdOrHandle);
      if (!analytics) return null;
      return {
        sections: coachDashboardSectionsSchema.parse(meta.sections),
        analytics,
        generatedAt: cached.generatedAt.toISOString(),
        expiresAt: cached.expiresAt.toISOString(),
        source: meta.source === 'gemini' ? 'gemini' : 'fallback',
        cached: true,
        postWorkoutInsight: await getLatestPostWorkoutInsight(internalId),
        geminiEnabled: isGeminiConfigured(),
      };
    }
  }

  const result = await generateCoachDashboard(userIdOrHandle, 'first_open', false);
  return {
    ...result,
    postWorkoutInsight: await getLatestPostWorkoutInsight(internalId),
    geminiEnabled: isGeminiConfigured(),
  };
}

async function getLatestPostWorkoutInsight(userId: string) {
  const row = await prisma.aiInsight.findFirst({
    where: {
      userId,
      type: AiInsightType.post_workout,
      expiresAt: { gt: new Date() },
    },
    orderBy: { generatedAt: 'desc' },
  });
  if (!row) return null;
  const meta = row.metadata as PostWorkoutInsight | null;
  return {
    headline: meta?.headline ?? row.insight,
    insight: meta?.insight ?? row.insight,
    ecoNote: meta?.ecoNote,
    generatedAt: row.generatedAt.toISOString(),
  };
}

export async function generatePostWorkoutInsight(
  userIdOrHandle: string,
  activityId: string
): Promise<void> {
  const internalId = await resolveInternalUserId(userIdOrHandle);
  if (!internalId) return;

  const existing = await prisma.aiInsight.findFirst({
    where: {
      userId: internalId,
      type: AiInsightType.post_workout,
      trigger: `workout:${activityId}`,
    },
  });
  if (existing) return;

  const activity = await prisma.activity.findFirst({
    where: { id: activityId, userId: internalId },
  });
  if (!activity) return;

  const analytics = await buildUserCoachAnalytics(userIdOrHandle);
  if (!analytics) return;

  let payload: PostWorkoutInsight;

  if (isGeminiConfigured()) {
    try {
      const raw = await generateGeminiJson<unknown>(
        COACH_SYSTEM_PROMPT,
        `Return JSON: { "headline": string, "insight": string, "ecoNote"?: string }
Analyze this completed workout in context of user analytics. Reference numbers. No generic praise.

Workout: ${JSON.stringify({
          type: activity.type,
          distanceKm: activity.distanceKm,
          durationMin: activity.durationMin,
          calories: activity.calories,
          moneySaved: activity.moneySaved,
          co2Saved: activity.co2Saved,
          weather: activity.weatherDescription,
        })}

User analytics: ${JSON.stringify(analytics)}`
      );
      payload = postWorkoutInsightSchema.parse(raw);
    } catch {
      payload = buildFallbackPostWorkout(analytics, activity);
    }
  } else {
    payload = buildFallbackPostWorkout(analytics, activity);
  }

  await saveInsight(
    internalId,
    AiInsightType.post_workout,
    payload.headline,
    { ...payload, activityId },
    `workout:${activityId}`,
    POST_WORKOUT_TTL_HOURS
  );

  // Refresh dashboard in background after workout (respect cache unless stale > 6h)
  const dash = await getValidCachedDashboard(internalId);
  if (!dash || dash.generatedAt < new Date(Date.now() - 6 * 3600000)) {
    generateCoachDashboard(userIdOrHandle, 'workout_complete', true).catch((e) =>
      console.error('Post-workout dashboard refresh failed:', e)
    );
  }
}

/** Fire-and-forget after activity complete */
export function schedulePostWorkoutAiInsight(userIdOrHandle: string, activityId: string): void {
  setImmediate(() => {
    generatePostWorkoutInsight(userIdOrHandle, activityId).catch((e) =>
      console.error('Post-workout AI insight error:', e)
    );
  });
}
