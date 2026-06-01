import { ActivityType } from '@prisma/client';
import { prisma } from '../lib/prisma';

const TZ = process.env.CRON_TIMEZONE ?? 'Asia/Kolkata';
const CURRENCY = process.env.CURRENCY_SYMBOL ?? '₹';

type ActivitySlice = {
  type: ActivityType;
  distanceKm: number;
  steps: number;
  durationMin: number;
  calories: number;
  moneySaved: number;
  co2Saved: number;
  createdAt: Date;
  weatherDescription: string | null;
  weatherTempC: number | null;
};

export interface UserCoachAnalytics {
  currencySymbol: string;
  userName: string;
  weeklyDistanceKm: number;
  weeklyWorkouts: number;
  weeklyCalories: number;
  weeklyCo2SavedKg: number;
  weeklyMoneySaved: number;
  weeklySteps: number;
  lastWeekDistanceKm: number;
  lastWeekWorkouts: number;
  lastWeekCalories: number;
  monthlyDistanceKm: number;
  monthlyCo2SavedKg: number;
  monthlyMoneySaved: number;
  consistencyTrend: 'Improving' | 'Declining' | 'Stable';
  consistencyChangePercent: number;
  streakDays: number;
  longestStreakDays: number;
  favoriteWorkout: string;
  workoutTypeBreakdown: Record<string, number>;
  caloriesPerKmByType: Record<string, number>;
  preferredWorkoutTime: string;
  hourDistribution: Record<string, number>;
  avgPaceMinPerKm: number | null;
  avgActiveDurationMin: number;
  activeDaysThisWeek: number;
  activeDaysLastWeek: number;
  lastWorkoutAt: string | null;
  lastWorkoutType: string | null;
  daysSinceLastWorkout: number | null;
  intenseWorkoutYesterday: boolean;
  activeChallenges: { title: string; progressPercent: number; detail: string }[];
  recentWeatherSummary: string | null;
  paceTrendPercent: number | null;
  co2OffsetCarKmEquivalent: number;
  totalLifetimeWorkouts: number;
}

function dateKeyInTz(d: Date): string {
  return d.toLocaleDateString('en-CA', { timeZone: TZ });
}

function hourBucket(d: Date): string {
  const hour = Number(
    new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', hour12: false }).format(d)
  );
  if (hour >= 5 && hour < 12) return 'Morning';
  if (hour >= 12 && hour < 17) return 'Afternoon';
  if (hour >= 17 && hour < 21) return 'Evening';
  return 'Night';
}

function sumActivities(acts: ActivitySlice[]) {
  return acts.reduce(
    (acc, a) => ({
      distanceKm: acc.distanceKm + a.distanceKm,
      workouts: acc.workouts + 1,
      calories: acc.calories + a.calories,
      co2Saved: acc.co2Saved + a.co2Saved,
      moneySaved: acc.moneySaved + a.moneySaved,
      steps: acc.steps + a.steps,
      durationMin: acc.durationMin + a.durationMin,
    }),
    { distanceKm: 0, workouts: 0, calories: 0, co2Saved: 0, moneySaved: 0, steps: 0, durationMin: 0 }
  );
}

function computeStreak(activityDates: string[]): { current: number; longest: number } {
  const unique = [...new Set(activityDates)].sort();
  if (unique.length === 0) return { current: 0, longest: 0 };

  let longest = 1;
  let run = 1;
  for (let i = 1; i < unique.length; i++) {
    const prev = new Date(unique[i - 1] + 'T12:00:00Z');
    const cur = new Date(unique[i] + 'T12:00:00Z');
    const diffDays = Math.round((cur.getTime() - prev.getTime()) / 86400000);
    if (diffDays === 1) {
      run += 1;
      longest = Math.max(longest, run);
    } else {
      run = 1;
    }
  }

  const todayKey = dateKeyInTz(new Date());
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = dateKeyInTz(yesterday);

  let current = 0;
  const set = new Set(unique);
  if (set.has(todayKey)) {
    current = 1;
    let cursor = new Date();
    for (let i = 0; i < 400; i++) {
      cursor.setDate(cursor.getDate() - 1);
      const key = dateKeyInTz(cursor);
      if (set.has(key)) current += 1;
      else break;
    }
  } else if (set.has(yesterdayKey)) {
    current = 1;
    let cursor = yesterday;
    for (let i = 0; i < 400; i++) {
      cursor.setDate(cursor.getDate() - 1);
      const key = dateKeyInTz(cursor);
      if (set.has(key)) current += 1;
      else break;
    }
  }

  return { current, longest };
}

async function resolveInternalUserId(userIdOrHandle: string): Promise<string | null> {
  const user = await prisma.user.findFirst({
    where: { OR: [{ id: userIdOrHandle }, { userId: userIdOrHandle }] },
    select: { id: true },
  });
  return user?.id ?? null;
}

export async function buildUserCoachAnalytics(
  userIdOrHandle: string
): Promise<UserCoachAnalytics | null> {
  const internalId = await resolveInternalUserId(userIdOrHandle);
  if (!internalId) return null;

  const user = await prisma.user.findUnique({
    where: { id: internalId },
    select: { name: true, displayName: true },
  });

  const since = new Date();
  since.setDate(since.getDate() - 120);

  const activities = await prisma.activity.findMany({
    where: { userId: internalId, createdAt: { gte: since } },
    orderBy: { createdAt: 'desc' },
    select: {
      type: true,
      distanceKm: true,
      steps: true,
      durationMin: true,
      calories: true,
      moneySaved: true,
      co2Saved: true,
      createdAt: true,
      weatherDescription: true,
      weatherTempC: true,
    },
  });

  const now = new Date();
  const weekStart = new Date(now);
  weekStart.setDate(weekStart.getDate() - 7);
  const lastWeekStart = new Date(now);
  lastWeekStart.setDate(lastWeekStart.getDate() - 14);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  const thisWeek = activities.filter((a) => a.createdAt >= weekStart);
  const lastWeek = activities.filter(
    (a) => a.createdAt >= lastWeekStart && a.createdAt < weekStart
  );
  const thisMonth = activities.filter((a) => a.createdAt >= monthStart);

  const week = sumActivities(thisWeek);
  const prevWeek = sumActivities(lastWeek);
  const month = sumActivities(thisMonth);

  const consistencyChangePercent =
    prevWeek.workouts > 0
      ? Math.round(((week.workouts - prevWeek.workouts) / prevWeek.workouts) * 100)
      : week.workouts > 0
        ? 100
        : 0;

  let consistencyTrend: UserCoachAnalytics['consistencyTrend'] = 'Stable';
  if (consistencyChangePercent >= 15) consistencyTrend = 'Improving';
  else if (consistencyChangePercent <= -15) consistencyTrend = 'Declining';

  const typeCounts: Record<string, number> = {};
  const typeDistance: Record<string, number> = {};
  const typeCalories: Record<string, number> = {};
  const hourDistribution: Record<string, number> = {
    Morning: 0,
    Afternoon: 0,
    Evening: 0,
    Night: 0,
  };

  for (const a of activities) {
    typeCounts[a.type] = (typeCounts[a.type] ?? 0) + 1;
    typeDistance[a.type] = (typeDistance[a.type] ?? 0) + a.distanceKm;
    typeCalories[a.type] = (typeCalories[a.type] ?? 0) + a.calories;
    const bucket = hourBucket(a.createdAt);
    hourDistribution[bucket] = (hourDistribution[bucket] ?? 0) + 1;
  }

  const favoriteWorkout =
    Object.entries(typeCounts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'walking';

  const preferredWorkoutTime =
    Object.entries(hourDistribution).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'Evening';

  const caloriesPerKmByType: Record<string, number> = {};
  for (const t of Object.keys(typeDistance)) {
    const dist = typeDistance[t];
    if (dist > 0.1) {
      caloriesPerKmByType[t] = Math.round((typeCalories[t] / dist) * 10) / 10;
    }
  }

  const paceActivities = thisWeek.filter((a) =>
    ['walking', 'running', 'jogging', 'cycling'].includes(a.type)
  );
  const paceDist = paceActivities.reduce((s, a) => s + a.distanceKm, 0);
  const paceDur = paceActivities.reduce((s, a) => s + a.durationMin, 0);
  const avgPaceMinPerKm = paceDist > 0.2 ? Math.round((paceDur / paceDist) * 10) / 10 : null;

  const lastWeekPaceActs = lastWeek.filter((a) =>
    ['walking', 'running', 'jogging', 'cycling'].includes(a.type)
  );
  const lwDist = lastWeekPaceActs.reduce((s, a) => s + a.distanceKm, 0);
  const lwDur = lastWeekPaceActs.reduce((s, a) => s + a.durationMin, 0);
  const lwPace = lwDist > 0.2 ? lwDur / lwDist : null;
  let paceTrendPercent: number | null = null;
  if (avgPaceMinPerKm != null && lwPace != null && lwPace > 0) {
    paceTrendPercent = Math.round(((lwPace - avgPaceMinPerKm) / lwPace) * 100);
  }

  const activeDaysThisWeek = new Set(thisWeek.map((a) => dateKeyInTz(a.createdAt))).size;
  const activeDaysLastWeek = new Set(lastWeek.map((a) => dateKeyInTz(a.createdAt))).size;

  const dateKeys = activities.map((a) => dateKeyInTz(a.createdAt));
  const { current: streakDays, longest: longestStreakDays } = computeStreak(dateKeys);

  const last = activities[0];
  const daysSinceLastWorkout = last
    ? Math.floor((now.getTime() - last.createdAt.getTime()) / 86400000)
    : null;

  const yesterdayKey = dateKeyInTz(new Date(now.getTime() - 86400000));
  const intenseWorkoutYesterday = activities.some(
    (a) =>
      dateKeyInTz(a.createdAt) === yesterdayKey &&
      (a.type === 'cycling' || a.type === 'running') &&
      a.distanceKm >= 5
  );

  const recentWeather = activities.find((a) => a.weatherDescription);
  const recentWeatherSummary = recentWeather
    ? `${recentWeather.weatherDescription}${recentWeather.weatherTempC != null ? ` (${Math.round(recentWeather.weatherTempC)}°C)` : ''}`
    : null;

  const activeChallenges = await getChallengeProgress(internalId);

  const co2GramsMonth = month.co2Saved;
  const co2OffsetCarKmEquivalent = Math.round(co2GramsMonth / 120);

  return {
    currencySymbol: CURRENCY,
    userName: user?.displayName ?? user?.name ?? 'Athlete',
    weeklyDistanceKm: Math.round(week.distanceKm * 10) / 10,
    weeklyWorkouts: week.workouts,
    weeklyCalories: Math.round(week.calories),
    weeklyCo2SavedKg: Math.round((week.co2Saved / 1000) * 10) / 10,
    weeklyMoneySaved: Math.round(week.moneySaved),
    weeklySteps: week.steps,
    lastWeekDistanceKm: Math.round(prevWeek.distanceKm * 10) / 10,
    lastWeekWorkouts: prevWeek.workouts,
    lastWeekCalories: Math.round(prevWeek.calories),
    monthlyDistanceKm: Math.round(month.distanceKm * 10) / 10,
    monthlyCo2SavedKg: Math.round((month.co2Saved / 1000) * 10) / 10,
    monthlyMoneySaved: Math.round(month.moneySaved),
    consistencyTrend,
    consistencyChangePercent,
    streakDays,
    longestStreakDays,
    favoriteWorkout,
    workoutTypeBreakdown: typeCounts,
    caloriesPerKmByType,
    preferredWorkoutTime,
    hourDistribution,
    avgPaceMinPerKm,
    avgActiveDurationMin:
      week.workouts > 0 ? Math.round(week.durationMin / week.workouts) : 0,
    activeDaysThisWeek,
    activeDaysLastWeek,
    lastWorkoutAt: last ? last.createdAt.toISOString() : null,
    lastWorkoutType: last?.type ?? null,
    daysSinceLastWorkout,
    intenseWorkoutYesterday,
    activeChallenges,
    recentWeatherSummary,
    paceTrendPercent,
    co2OffsetCarKmEquivalent,
    totalLifetimeWorkouts: activities.length,
  };
}

async function getChallengeProgress(userId: string) {
  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);

  const joined = await prisma.challengeParticipant.findMany({
    where: { userId },
    include: { challenge: true },
  });

  const monthActivities = await prisma.activity.findMany({
    where: { userId, createdAt: { gte: startOfMonth, lte: endOfMonth } },
    select: { distanceKm: true, moneySaved: true, steps: true },
  });

  const totals = monthActivities.reduce(
    (acc, a) => ({
      distance: acc.distance + a.distanceKm,
      moneySaved: acc.moneySaved + a.moneySaved,
      steps: acc.steps + a.steps,
    }),
    { distance: 0, moneySaved: 0, steps: 0 }
  );

  return joined
    .filter(
      (p) =>
        p.challenge.periodStart <= endOfMonth && p.challenge.periodEnd >= startOfMonth
    )
    .map((p) => {
      const c = p.challenge;
      let current = 0;
      if (c.type === 'distance') current = totals.distance;
      else if (c.type === 'moneySaved') current = totals.moneySaved;
      else current = totals.steps;

      const progressPercent = Math.min(100, Math.round((current / c.targetValue) * 100));
      const remaining = Math.max(0, Math.round((c.targetValue - current) * 10) / 10);
      return {
        title: c.title,
        progressPercent,
        detail: `${progressPercent}% complete (${remaining} ${c.unit} remaining)`,
      };
    });
}
