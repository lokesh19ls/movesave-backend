import { prisma } from '../lib/prisma';

export type LeaderboardFilter = 'distance' | 'moneySaved';
export type LeaderboardPeriod = 'week' | 'month';

export async function getLeaderboard(
  filter: LeaderboardFilter,
  period: LeaderboardPeriod,
  limit = 50,
  currentUserId?: string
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
    include: { user: { select: { id: true, name: true, displayName: true } } },
  });

  const agg = new Map<
    string,
    { userId: string; displayName: string; value: number }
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
      displayName,
      value: Math.round(value * 100) / 100,
    });
  }

  const sorted = Array.from(agg.values()).sort((a, b) => b.value - a.value);
  return sorted.slice(0, limit).map((e, i) => ({
    userId: e.userId,
    displayName: e.displayName,
    value: e.value,
    rank: i + 1,
    isCurrentUser: currentUserId ? e.userId === currentUserId : false,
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

export async function getChallenges(userId?: string) {
  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);

  const challenges = await prisma.challenge.findMany({
    where: {
      periodStart: { lte: startOfMonth },
      periodEnd: { gte: endOfMonth },
    },
    include: { participants: true },
  });

  return challenges.map((c) => {
    const isJoined = userId
      ? c.participants.some((p) => p.userId === userId)
      : false;
    return {
      id: c.id,
      title: c.title,
      description: c.description,
      targetValue: c.targetValue,
      unit: c.unit,
      type: c.type,
      progress: 0,
      isJoined,
    };
  });
}

export async function getFeed(limit = 30) {
  const activities = await prisma.activity.findMany({
    orderBy: { createdAt: 'desc' },
    take: limit,
    include: {
      user: { select: { id: true, name: true, displayName: true } },
    },
  });

  return activities.map((a) => ({
    id: a.id,
    userId: a.user.id,
    userName: a.user.displayName ?? a.user.name ?? 'Anonymous',
    session: {
      type: a.type,
      distanceKm: a.distanceKm,
      durationMin: a.durationMin,
      calories: a.calories,
    },
    timestamp: a.createdAt,
  }));
}
