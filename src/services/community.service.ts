import { prisma } from '../lib/prisma';
import * as pushService from './push.service';
import { avatarUrlForUser } from './avatar.service';

export type LeaderboardFilter = 'distance' | 'moneySaved';
export type LeaderboardPeriod = 'week' | 'month';

export async function getLeaderboard(
  filter: LeaderboardFilter,
  period: LeaderboardPeriod,
  limit = 50,
  currentUserId?: string,
  apiBaseUrl?: string
) {
  const now = new Date();
  const start = new Date(now);
  if (period === 'week') {
    start.setDate(start.getDate() - 7);
  } else {
    start.setMonth(start.getMonth() - 1);
  }

  const activities = await prisma.activity.findMany({
    where: { createdAt: { gte: start, lte: now } },
    include: {
      user: {
        select: {
          id: true,
          userId: true,
          name: true,
          displayName: true,
          avatarUpdatedAt: true,
          avatarData: true,
        },
      },
    },
  });

  const agg = new Map<
    string,
    {
      userId: string;
      userHandle: string;
      displayName: string;
      value: number;
      avatarUpdatedAt: Date | null;
    }
  >();

  for (const a of activities) {
    const key = a.userId;
    const existing = agg.get(key);
    const displayName = a.user.displayName ?? a.user.name ?? a.user.id.slice(0, 8);
    const value =
      filter === 'distance'
        ? (existing?.value ?? 0) + a.distanceKm
        : (existing?.value ?? 0) + a.moneySaved;

    agg.set(key, {
      userId: a.userId,
      userHandle: a.user.userId,
      displayName,
      value: Math.round(value * 100) / 100,
      avatarUpdatedAt: a.user.avatarData ? a.user.avatarUpdatedAt : null,
    });
  }

  const sorted = Array.from(agg.values()).sort((a, b) => b.value - a.value);
  return sorted.slice(0, limit).map((e, i) => ({
    userId: e.userId,
    displayName: e.displayName,
    value: e.value,
    rank: i + 1,
    isCurrentUser: currentUserId ? e.userId === currentUserId : false,
    avatarUrl:
      apiBaseUrl && e.avatarUpdatedAt
        ? avatarUrlForUser(apiBaseUrl, {
            userId: e.userHandle,
            avatarUpdatedAt: e.avatarUpdatedAt,
          })
        : null,
  }));
}

export async function joinChallenge(userId: string, challengeId: string) {
  return prisma.challengeParticipant.create({
    data: { userId, challengeId },
    include: { challenge: true },
  });
}

export async function leaveChallenge(userId: string, challengeId: string) {
  return prisma.challengeParticipant.deleteMany({
    where: { userId, challengeId },
  });
}

/**
 * Check if user just completed any joined challenge (progress crossed target with this activity).
 * Sends push notification for each newly completed challenge.
 */
export async function checkAndNotifyChallengeCompletion(
  userId: string,
  activityContribution: { distanceKm: number; moneySaved: number; steps: number },
  excludeActivityId?: string
): Promise<void> {
  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);

  const joined = await prisma.challengeParticipant.findMany({
    where: { userId },
    include: { challenge: true },
  });
  const relevantChallenges = joined.filter(
    (p) =>
      p.challenge.periodStart <= startOfMonth &&
      p.challenge.periodEnd >= endOfMonth
  );

  const whereClause: { userId: string; createdAt: { gte: Date; lte: Date }; id?: { not: string } } = {
    userId,
    createdAt: { gte: startOfMonth, lte: endOfMonth },
  };
  if (excludeActivityId) {
    whereClause.id = { not: excludeActivityId };
  }
  const activitiesExcludingThis = await prisma.activity.findMany({
    where: whereClause,
    select: { distanceKm: true, moneySaved: true, steps: true },
  });
  const prevTotals = activitiesExcludingThis.reduce(
    (acc, a) => ({
      distance: acc.distance + a.distanceKm,
      moneySaved: acc.moneySaved + a.moneySaved,
      steps: acc.steps + a.steps,
    }),
    { distance: 0, moneySaved: 0, steps: 0 }
  );

  const newTotals = {
    distance: prevTotals.distance + activityContribution.distanceKm,
    moneySaved: prevTotals.moneySaved + activityContribution.moneySaved,
    steps: prevTotals.steps + activityContribution.steps,
  };

  for (const p of relevantChallenges) {
    const c = p.challenge;
    const prevProgress =
      c.type === 'distance'
        ? prevTotals.distance
        : c.type === 'moneySaved'
          ? prevTotals.moneySaved
          : prevTotals.steps;
    const currProgress =
      c.type === 'distance'
        ? newTotals.distance
        : c.type === 'moneySaved'
          ? newTotals.moneySaved
          : newTotals.steps;
    if (prevProgress < c.targetValue && currProgress >= c.targetValue) {
      pushService.notifyChallengeComplete(userId, c.title).catch(() => {});
    }
  }
}

export async function getChallenges(userId?: string) {
  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);

  // Overlap with current calendar month (not "must contain entire month").
  // Previously periodStart ≤ month-start AND periodEnd ≥ month-end hid valid monthly challenges
  // whenever periods did not exactly wrap the full month, or after seed months rolled over.
  const challenges = await prisma.challenge.findMany({
    where: {
      AND: [{ periodStart: { lte: endOfMonth } }, { periodEnd: { gte: startOfMonth } }],
    },
    include: { participants: true },
    orderBy: { createdAt: 'asc' },
  });

  let userProgressMap: Map<string, { distance: number; moneySaved: number; steps: number }> =
    new Map();
  if (userId) {
    const activities = await prisma.activity.findMany({
      where: {
        userId,
        createdAt: { gte: startOfMonth, lte: endOfMonth },
      },
      select: { distanceKm: true, moneySaved: true, steps: true },
    });
    const totals = activities.reduce(
      (acc, a) => ({
        distance: acc.distance + a.distanceKm,
        moneySaved: acc.moneySaved + a.moneySaved,
        steps: acc.steps + a.steps,
      }),
      { distance: 0, moneySaved: 0, steps: 0 }
    );
    userProgressMap.set(userId, totals);
  }

  const rows = challenges.map((c) => {
    const isJoined = userId ? c.participants.some((p) => p.userId === userId) : false;
    const totals = userId ? userProgressMap.get(userId) : null;
    const progress =
      totals && isJoined
        ? c.type === 'distance'
          ? Math.round(totals.distance * 100) / 100
          : c.type === 'moneySaved'
            ? Math.round(totals.moneySaved * 100) / 100
            : totals.steps
        : 0;
    const isCompleted = isJoined && progress >= c.targetValue;
    return {
      id: c.id,
      title: c.title,
      description: c.description,
      targetValue: c.targetValue,
      unit: c.unit,
      type: c.type,
      progress,
      isJoined,
      isCompleted,
    };
  });

  return rows.sort((a, b) => (a.isCompleted === b.isCompleted ? 0 : a.isCompleted ? 1 : -1));
}

export async function getFeed(limit = 30, apiBaseUrl?: string) {
  const activities = await prisma.activity.findMany({
    orderBy: { createdAt: 'desc' },
    take: limit,
    include: {
      user: {
        select: {
          id: true,
          userId: true,
          name: true,
          displayName: true,
          avatarUpdatedAt: true,
          avatarData: true,
        },
      },
    },
  });

  return activities.map((a) => ({
    id: a.id,
    userId: a.user.id,
    userName: a.user.displayName ?? a.user.name ?? 'Anonymous',
    avatarUrl:
      apiBaseUrl && a.user.avatarData && a.user.avatarUpdatedAt
        ? avatarUrlForUser(apiBaseUrl, {
            userId: a.user.userId,
            avatarUpdatedAt: a.user.avatarUpdatedAt,
          })
        : null,
    session: {
      type: a.type,
      distanceKm: a.distanceKm,
      durationMin: a.durationMin,
      calories: a.calories,
    },
    timestamp: a.createdAt,
  }));
}
