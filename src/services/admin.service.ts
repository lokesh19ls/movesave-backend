import crypto from 'crypto';
import bcrypt from 'bcrypt';
import { ActivityType, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { getServerUptimeSeconds } from '../lib/server-state';
import {
  aggregateUserStats,
  computeStreak,
  dateKey,
  daysAgo,
  mapActivityTypeLabel,
  paginated,
  profilePictureUrl,
  startOfDay,
  toChartPoints,
  type ChartPoint,
} from '../lib/admin-helpers';
import { ACTIVITY_TYPE_GROUPS } from '../schemas/admin.schema';
import type { AdminNotificationInput } from '../schemas/admin.schema';

const ONESIGNAL_APP_ID = process.env.ONESIGNAL_APP_ID;
const ONESIGNAL_REST_API_KEY = process.env.ONESIGNAL_REST_API_KEY;
const SALT_ROUNDS = 10;

function emptyStats() {
  return {
    totalDistance: 0,
    totalMoneySaved: 0,
    totalCo2Saved: 0,
    caloriesBurned: 0,
    totalWalks: 0,
    totalRuns: 0,
    totalCycling: 0,
    lastActive: null as Date | null,
  };
}

async function buildUserListItem(
  user: {
    id: string;
    userId: string;
    name: string;
    email: string;
    phone: string | null;
    gender: string | null;
    age: number | null;
    heightCm: number | null;
    weightKg: number | null;
    avatarUpdatedAt: Date | null;
    avatarData: Buffer | null;
    createdAt: Date;
    lastLoginAt: Date | null;
    isActive: boolean;
    isVerified: boolean;
  },
  stats: ReturnType<typeof emptyStats> & { currentStreak?: number; longestStreak?: number },
  apiBaseUrl?: string
) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    gender: user.gender,
    age: user.age,
    height: user.heightCm,
    weight: user.weightKg,
    profilePicture: profilePictureUrl(apiBaseUrl, user),
    joinedDate: user.createdAt.toISOString(),
    createdAt: user.createdAt.toISOString(),
    lastActive: stats.lastActive?.toISOString() ?? null,
    lastLogin: user.lastLoginAt?.toISOString() ?? null,
    totalDistance: stats.totalDistance,
    totalMoneySaved: stats.totalMoneySaved,
    totalCo2Saved: stats.totalCo2Saved,
    caloriesBurned: stats.caloriesBurned,
    currentStreak: stats.currentStreak ?? 0,
    longestStreak: stats.longestStreak ?? 0,
    totalWalks: stats.totalWalks,
    totalRuns: stats.totalRuns,
    totalCycling: stats.totalCycling,
    isActive: user.isActive,
    isVerified: user.isVerified,
  };
}

async function chartUserGrowth(days: number): Promise<ChartPoint[]> {
  const since = daysAgo(days);
  const users = await prisma.user.findMany({
    where: { createdAt: { gte: since } },
    select: { createdAt: true },
    orderBy: { createdAt: 'asc' },
  });
  const buckets = new Map<string, number>();
  for (let i = 0; i <= days; i++) buckets.set(dateKey(daysAgo(days - i)), 0);
  for (const u of users) {
    const k = dateKey(u.createdAt);
    buckets.set(k, (buckets.get(k) ?? 0) + 1);
  }
  return toChartPoints(buckets);
}

async function chartActiveUsers(days: number): Promise<ChartPoint[]> {
  const since = daysAgo(days);
  const activities = await prisma.activity.findMany({
    where: { createdAt: { gte: since } },
    select: { userId: true, createdAt: true },
  });
  const buckets = new Map<string, Set<string>>();
  for (let i = 0; i <= days; i++) buckets.set(dateKey(daysAgo(days - i)), new Set());
  for (const a of activities) {
    const k = dateKey(a.createdAt);
    buckets.get(k)?.add(a.userId);
  }
  const counts = new Map<string, number>();
  for (const [k, set] of buckets) counts.set(k, set.size);
  return toChartPoints(counts);
}

async function chartActivityMetric(
  days: number,
  field: 'distanceKm' | 'moneySaved' | 'co2Saved'
): Promise<ChartPoint[]> {
  const since = daysAgo(days);
  const activities = await prisma.activity.findMany({
    where: { createdAt: { gte: since } },
    select: { createdAt: true, distanceKm: true, moneySaved: true, co2Saved: true },
  });
  const buckets = new Map<string, number>();
  for (let i = 0; i <= days; i++) buckets.set(dateKey(daysAgo(days - i)), 0);
  for (const a of activities) {
    const k = dateKey(a.createdAt);
    const val = field === 'distanceKm' ? a.distanceKm : field === 'moneySaved' ? a.moneySaved : a.co2Saved;
    buckets.set(k, (buckets.get(k) ?? 0) + val);
  }
  return toChartPoints(buckets);
}

async function chartActivityTypeDistribution(): Promise<ChartPoint[]> {
  const rows = await prisma.activity.groupBy({
    by: ['type'],
    _count: { _all: true },
  });
  const buckets = new Map<string, number>();
  for (const r of rows) {
    const label = mapActivityTypeLabel(r.type);
    buckets.set(label, (buckets.get(label) ?? 0) + r._count._all);
  }
  return toChartPoints(buckets, false);
}

export async function getAdminDashboard(apiBaseUrl?: string) {
  const now = new Date();
  const todayStart = startOfDay(now);
  const weekStart = daysAgo(7);

  const [
    totalUsers,
    newUsersToday,
    newUsersThisWeek,
    activityAgg,
    recentActivities,
    activeTodayIds,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { createdAt: { gte: todayStart } } }),
    prisma.user.count({ where: { createdAt: { gte: weekStart } } }),
    prisma.activity.aggregate({
      _sum: { distanceKm: true, calories: true, moneySaved: true, co2Saved: true },
      _count: { _all: true },
    }),
    prisma.activity.findMany({
      take: 10,
      orderBy: { createdAt: 'desc' },
      include: {
        user: {
          select: {
            name: true,
            userId: true,
            avatarUpdatedAt: true,
            avatarData: true,
          },
        },
      },
    }),
    prisma.activity.findMany({
      where: { createdAt: { gte: todayStart } },
      select: { userId: true },
      distinct: ['userId'],
    }),
  ]);

  const [userGrowth, dailyActiveUsers, weeklyActiveUsers, monthlyActiveUsers] = await Promise.all([
    chartUserGrowth(30),
    chartActiveUsers(14),
    chartActiveUsers(56),
    chartActiveUsers(30),
  ]);

  const [distanceTrend, moneySavedTrend, co2SavedTrend, activityTypeDistribution] =
    await Promise.all([
      chartActivityMetric(30, 'distanceKm'),
      chartActivityMetric(30, 'moneySaved'),
      chartActivityMetric(30, 'co2Saved'),
      chartActivityTypeDistribution(),
    ]);

  return {
    stats: {
      totalUsers,
      activeUsersToday: activeTodayIds.length,
      newUsersToday,
      newUsersThisWeek,
      totalActivities: activityAgg._count._all,
      totalDistance: Math.round((activityAgg._sum.distanceKm ?? 0) * 100) / 100,
      totalCalories: Math.round((activityAgg._sum.calories ?? 0) * 100) / 100,
      totalMoneySaved: Math.round((activityAgg._sum.moneySaved ?? 0) * 100) / 100,
      totalCo2Saved: Math.round((activityAgg._sum.co2Saved ?? 0) * 100) / 100,
    },
    charts: {
      userGrowth,
      dailyActiveUsers,
      weeklyActiveUsers,
      monthlyActiveUsers,
      activityTypeDistribution,
      distanceTrend,
      moneySavedTrend,
      co2SavedTrend,
    },
    recentActivities: recentActivities.map((a) => ({
      id: a.id,
      userName: a.user.name,
      activityType: mapActivityTypeLabel(a.type),
      distance: a.distanceKm,
      duration: a.durationMin,
      moneySaved: a.moneySaved,
      date: a.createdAt.toISOString(),
      user: {
        name: a.user.name,
        profilePicture: profilePictureUrl(apiBaseUrl, a.user),
      },
    })),
  };
}

export async function listAdminUsers(
  query: {
    page: number;
    limit: number;
    search?: string;
    sortBy: string;
    sortOrder: 'asc' | 'desc';
    filter?: string;
  },
  apiBaseUrl?: string
) {
  const where: Prisma.UserWhereInput = {};
  if (query.search) {
    where.OR = [
      { name: { contains: query.search, mode: 'insensitive' } },
      { email: { contains: query.search, mode: 'insensitive' } },
      { phone: { contains: query.search } },
      { userId: { contains: query.search, mode: 'insensitive' } },
    ];
  }
  if (query.filter === 'active') where.isActive = true;
  if (query.filter === 'inactive') where.isActive = false;
  if (query.filter === 'verified') where.isVerified = true;
  if (query.filter === 'unverified') where.isVerified = false;

  const orderBy: Prisma.UserOrderByWithRelationInput = {
    [query.sortBy]: query.sortOrder,
  };

  const [total, users] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      orderBy,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      select: {
        id: true,
        userId: true,
        name: true,
        email: true,
        phone: true,
        gender: true,
        age: true,
        heightCm: true,
        weightKg: true,
        avatarUpdatedAt: true,
        avatarData: true,
        createdAt: true,
        lastLoginAt: true,
        isActive: true,
        isVerified: true,
      },
    }),
  ]);

  const statsMap = await aggregateUserStats(users.map((u) => u.id));

  const data = await Promise.all(
    users.map((u) => buildUserListItem(u, statsMap.get(u.id) ?? emptyStats(), apiBaseUrl))
  );

  return paginated(data, total, query.page, query.limit);
}

export async function getAdminUserDetail(userId: string, apiBaseUrl?: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      userId: true,
      name: true,
      email: true,
      phone: true,
      gender: true,
      age: true,
      heightCm: true,
      weightKg: true,
      avatarUpdatedAt: true,
      avatarData: true,
      createdAt: true,
      lastLoginAt: true,
      isActive: true,
      isVerified: true,
    },
  });
  if (!user) throw new Error('User not found');

  const statsMap = await aggregateUserStats([userId]);
  const stats = statsMap.get(userId) ?? emptyStats();

  const activityDates = await prisma.activity.findMany({
    where: { userId },
    select: { createdAt: true },
    orderBy: { createdAt: 'desc' },
  });
  const streak = computeStreak(activityDates.map((a) => a.createdAt));

  const recentActivities = await prisma.activity.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    take: 10,
    include: {
      user: {
        select: { id: true, name: true, userId: true, avatarUpdatedAt: true, avatarData: true },
      },
    },
  });

  const participants = await prisma.challengeParticipant.findMany({
    where: { userId },
    include: { challenge: true },
    orderBy: { joinedAt: 'desc' },
  });

  const challenges = await Promise.all(
    participants.map(async (p) => {
      const progress = await getChallengeProgress(userId, p.challenge);
      const completed = progress >= p.challenge.targetValue;
      return {
        id: p.challenge.id,
        title: p.challenge.title,
        completedAt: completed ? p.joinedAt.toISOString() : null,
        reward: completed ? `${p.challenge.targetValue} ${p.challenge.unit}` : null,
      };
    })
  );

  return {
    user: await buildUserListItem(
      user,
      { ...stats, currentStreak: streak.current, longestStreak: streak.longest },
      apiBaseUrl
    ),
    badges: [] as Array<{ id: string; name: string; description: string; iconUrl: string; unlockedAt: string }>,
    challenges,
    recentActivities: recentActivities.map((a) => mapActivity(a, apiBaseUrl)),
  };
}

async function getChallengeProgress(
  userId: string,
  challenge: { type: string; periodStart: Date; periodEnd: Date; targetValue: number }
) {
  const activities = await prisma.activity.findMany({
    where: {
      userId,
      createdAt: { gte: challenge.periodStart, lte: challenge.periodEnd },
    },
  });
  if (challenge.type === 'distance') {
    return activities.reduce((s, a) => s + a.distanceKm, 0);
  }
  if (challenge.type === 'moneySaved') {
    return activities.reduce((s, a) => s + a.moneySaved, 0);
  }
  return activities.reduce((s, a) => s + a.steps, 0);
}

function mapActivity(
  a: {
    id: string;
    type: ActivityType;
    distanceKm: number;
    durationMin: number;
    calories: number;
    moneySaved: number;
    co2Saved: number;
    createdAt: Date;
    user: { id: string; name: string; userId: string; avatarUpdatedAt: Date | null; avatarData: Buffer | null };
  },
  apiBaseUrl?: string
) {
  return {
    id: a.id,
    activityType: mapActivityTypeLabel(a.type),
    type: mapActivityTypeLabel(a.type),
    distance: a.distanceKm,
    duration: a.durationMin,
    calories: a.calories,
    moneySaved: a.moneySaved,
    co2Saved: a.co2Saved,
    date: a.createdAt.toISOString(),
    createdAt: a.createdAt.toISOString(),
    user: {
      id: a.user.id,
      name: a.user.name,
      profilePicture: profilePictureUrl(apiBaseUrl, a.user),
    },
  };
}

export async function listUserActivities(
  userId: string,
  page: number,
  limit: number,
  apiBaseUrl?: string
) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
  if (!user) throw new Error('User not found');

  const where = { userId };
  const [total, rows] = await Promise.all([
    prisma.activity.count({ where }),
    prisma.activity.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
      include: {
        user: {
          select: { id: true, name: true, userId: true, avatarUpdatedAt: true, avatarData: true },
        },
      },
    }),
  ]);

  return paginated(rows.map((a) => mapActivity(a, apiBaseUrl)), total, page, limit);
}

export async function updateUserStatus(
  userId: string,
  input: { isActive?: boolean; status?: 'active' | 'inactive' }
) {
  const isActive = input.isActive ?? (input.status === 'inactive' ? false : input.status === 'active' ? true : undefined);
  if (isActive === undefined) throw new Error('isActive or status is required');
  const user = await prisma.user.update({
    where: { id: userId },
    data: { isActive },
    select: { id: true, isActive: true },
  });
  return user;
}

export async function verifyUser(userId: string, isVerified: boolean) {
  return prisma.user.update({
    where: { id: userId },
    data: { isVerified },
    select: { id: true, isVerified: true },
  });
}

export async function resetUserPassword(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
  if (!user) throw new Error('User not found');
  const temporaryPassword = crypto.randomBytes(6).toString('base64url');
  const passwordHash = await bcrypt.hash(temporaryPassword, SALT_ROUNDS);
  await prisma.user.update({ where: { id: userId }, data: { passwordHash } });
  return { message: 'Password reset', temporaryPassword };
}

export async function listAdminActivities(
  query: {
    page: number;
    limit: number;
    type?: 'walk' | 'run' | 'cycling';
    startDate?: string;
    endDate?: string;
  },
  apiBaseUrl?: string
) {
  const where: Prisma.ActivityWhereInput = {};
  if (query.type) {
    where.type = { in: ACTIVITY_TYPE_GROUPS[query.type] };
  }
  if (query.startDate || query.endDate) {
    where.createdAt = {};
    if (query.startDate) where.createdAt.gte = new Date(query.startDate);
    if (query.endDate) {
      const end = new Date(query.endDate);
      end.setHours(23, 59, 59, 999);
      where.createdAt.lte = end;
    }
  }

  const [total, rows] = await Promise.all([
    prisma.activity.count({ where }),
    prisma.activity.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      include: {
        user: {
          select: { id: true, name: true, userId: true, avatarUpdatedAt: true, avatarData: true },
        },
      },
    }),
  ]);

  return paginated(rows.map((a) => mapActivity(a, apiBaseUrl)), total, query.page, query.limit);
}

export async function getAdminAnalytics() {
  const [userRegistrations, dailyActiveUsers, weeklyActiveUsers, monthlyActiveUsers] =
    await Promise.all([
      chartUserGrowth(90),
      chartActiveUsers(14),
      chartActiveUsers(56),
      chartActiveUsers(30),
    ]);

  const [distanceTrend, moneySavedTrend, co2ReductionTrend] = await Promise.all([
    chartActivityMetric(30, 'distanceKm'),
    chartActivityMetric(30, 'moneySaved'),
    chartActivityMetric(30, 'co2Saved'),
  ]);

  const [userCount, durationAgg] = await Promise.all([
    prisma.user.count(),
    prisma.activity.aggregate({ _avg: { durationMin: true }, _sum: { distanceKm: true } }),
  ]);

  const totalDistance = durationAgg._sum.distanceKm ?? 0;
  const averageDistancePerUser =
    userCount > 0 ? Math.round((totalDistance / userCount) * 100) / 100 : 0;
  const averageActivityDuration = Math.round((durationAgg._avg.durationMin ?? 0) * 100) / 100;

  return {
    analytics: {
      userRegistrations,
      dailyActiveUsers,
      weeklyActiveUsers,
      monthlyActiveUsers,
      distanceTrend,
      moneySavedTrend,
      co2ReductionTrend,
      averageDistancePerUser,
      averageActivityDuration,
    },
  };
}

async function mapChallenge(challenge: {
  id: string;
  title: string;
  description: string | null;
  targetValue: number;
  unit: string;
  type: string;
  periodStart: Date;
  periodEnd: Date;
  participants: Array<{ userId: string }>;
}) {
  const now = new Date();
  const isActive = challenge.periodEnd >= now;
  const participantIds = challenge.participants.map((p) => p.userId);
  let completionRate = 0;
  let rewardsEarned = 0;

  if (participantIds.length > 0) {
    let completed = 0;
    for (const userId of participantIds) {
      const progress = await getChallengeProgress(userId, challenge);
      if (progress >= challenge.targetValue) {
        completed += 1;
        rewardsEarned += 1;
      }
    }
    completionRate = Math.round((completed / participantIds.length) * 10000) / 100;
  }

  return {
    id: challenge.id,
    title: challenge.title,
    description: challenge.description,
    isActive,
    participants: participantIds.length,
    completionRate,
    rewardsEarned,
    startDate: challenge.periodStart.toISOString(),
    endDate: challenge.periodEnd.toISOString(),
  };
}

export async function getAdminChallenges() {
  const now = new Date();
  const challenges = await prisma.challenge.findMany({
    include: { participants: { select: { userId: true } } },
    orderBy: { periodStart: 'desc' },
  });

  const mapped = await Promise.all(challenges.map(mapChallenge));
  return {
    activeChallenges: mapped.filter((c) => c.isActive),
    completedChallenges: mapped.filter((c) => !c.isActive),
  };
}

async function buildLeaderboardCategory(
  metric: 'distance' | 'moneySaved' | 'co2Saved' | 'activities' | 'streak',
  limit: number,
  apiBaseUrl?: string
) {
  if (metric === 'streak') {
    const users = await prisma.user.findMany({
      select: {
        id: true,
        name: true,
        userId: true,
        avatarUpdatedAt: true,
        avatarData: true,
        activities: { select: { createdAt: true } },
      },
    });
    const ranked = users
      .map((u) => ({
        user: u,
        value: computeStreak(u.activities.map((a) => a.createdAt)).longest,
      }))
      .filter((r) => r.value > 0)
      .sort((a, b) => b.value - a.value)
      .slice(0, limit);

    return ranked.map((r, i) => ({
      rank: i + 1,
      value: r.value,
      user: {
        id: r.user.id,
        name: r.user.name,
        profilePicture: profilePictureUrl(apiBaseUrl, r.user),
      },
    }));
  }

  const field =
    metric === 'distance'
      ? 'distanceKm'
      : metric === 'moneySaved'
        ? 'moneySaved'
        : metric === 'co2Saved'
          ? 'co2Saved'
          : null;

  if (field) {
    const rows = await prisma.activity.groupBy({
      by: ['userId'],
      _sum: { [field]: true },
    });
    const sorted = rows
      .map((r) => ({
        userId: r.userId,
        value: (r._sum as Record<string, number | null>)[field] ?? 0,
      }))
      .sort((a, b) => b.value - a.value)
      .slice(0, limit);
    const userIds = sorted.map((r) => r.userId);
    const users = await prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, name: true, userId: true, avatarUpdatedAt: true, avatarData: true },
    });
    const userMap = new Map(users.map((u) => [u.id, u]));
    return sorted.map((r, i) => {
      const u = userMap.get(r.userId)!;
      return {
        rank: i + 1,
        value: Math.round(r.value * 100) / 100,
        user: {
          id: u.id,
          name: u.name,
          profilePicture: profilePictureUrl(apiBaseUrl, u),
        },
      };
    });
  }

  const rows = await prisma.activity.groupBy({
    by: ['userId'],
    _count: { _all: true },
  });
  const sorted = rows
    .map((r) => ({ userId: r.userId, value: r._count._all }))
    .sort((a, b) => b.value - a.value)
    .slice(0, limit);
  const userIds = sorted.map((r) => r.userId);
  const users = await prisma.user.findMany({
    where: { id: { in: userIds } },
    select: { id: true, name: true, userId: true, avatarUpdatedAt: true, avatarData: true },
  });
  const userMap = new Map(users.map((u) => [u.id, u]));
  return sorted.map((r, i) => {
    const u = userMap.get(r.userId)!;
    return {
      rank: i + 1,
      value: r.value,
      user: {
        id: u.id,
        name: u.name,
        profilePicture: profilePictureUrl(apiBaseUrl, u),
      },
    };
  });
}

export async function getAdminLeaderboard(apiBaseUrl?: string, limit = 10) {
  const [distance, moneySaved, co2Saved, streak, activities] = await Promise.all([
    buildLeaderboardCategory('distance', limit, apiBaseUrl),
    buildLeaderboardCategory('moneySaved', limit, apiBaseUrl),
    buildLeaderboardCategory('co2Saved', limit, apiBaseUrl),
    buildLeaderboardCategory('streak', limit, apiBaseUrl),
    buildLeaderboardCategory('activities', limit, apiBaseUrl),
  ]);

  return {
    leaderboard: {
      distance,
      moneySaved,
      co2Saved,
      streak,
      activities,
      byDistance: distance,
      byMoneySaved: moneySaved,
      byCo2Saved: co2Saved,
    },
  };
}

export async function listFeedback(page: number, limit: number, apiBaseUrl?: string) {
  const [total, rows] = await Promise.all([
    prisma.feedback.count(),
    prisma.feedback.findMany({
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
      include: {
        user: {
          select: { id: true, name: true, userId: true, avatarUpdatedAt: true, avatarData: true },
        },
      },
    }),
  ]);

  const data = rows.map((f) => ({
    id: f.id,
    userName: f.user.name,
    rating: f.rating,
    message: f.message,
    date: f.createdAt.toISOString(),
    createdAt: f.createdAt.toISOString(),
    isResolved: f.isResolved,
    user: {
      id: f.user.id,
      name: f.user.name,
      profilePicture: profilePictureUrl(apiBaseUrl, f.user),
    },
  }));

  return paginated(data, total, page, limit);
}

export async function updateFeedback(id: string, isResolved: boolean) {
  return prisma.feedback.update({
    where: { id },
    data: { isResolved },
  });
}

export async function deleteFeedback(id: string) {
  await prisma.feedback.delete({ where: { id } });
}

export async function sendAdminNotification(input: AdminNotificationInput) {
  if (!ONESIGNAL_APP_ID || !ONESIGNAL_REST_API_KEY) {
    throw new Error('Push notifications not configured');
  }
  if (input.target === 'selected' && (!input.userIds?.length)) {
    throw new Error('userIds required when target is selected');
  }

  const payload: Record<string, unknown> = {
    app_id: ONESIGNAL_APP_ID,
    headings: { en: input.title },
    contents: { en: input.message },
  };
  if (input.imageUrl) {
    payload.big_picture = input.imageUrl;
    payload.ios_attachments = { id: input.imageUrl };
  }

  if (input.target === 'all') {
    payload.included_segments = ['Subscribed Users'];
  } else if (input.target === 'android') {
    payload.filters = [{ field: 'device_type', relation: '=', value: 1 }];
  } else if (input.target === 'ios') {
    payload.filters = [{ field: 'device_type', relation: '=', value: 0 }];
  } else if (input.target === 'selected' && input.userIds) {
    const users = await prisma.user.findMany({
      where: { id: { in: input.userIds } },
      select: { id: true, pushPlayerIds: true },
    });
    const ids = users.flatMap((u) => u.pushPlayerIds).filter(Boolean);
    if (!ids.length) throw new Error('No push devices found for selected users');
    payload.include_subscription_ids = ids;

    for (const u of users) {
      await prisma.notification.create({
        data: {
          userId: u.id,
          title: input.title,
          body: input.message,
          delivered: true,
          type: 'admin_broadcast',
        },
      });
    }
  }

  const res = await fetch('https://api.onesignal.com/notifications', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Key ${ONESIGNAL_REST_API_KEY}`,
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`OneSignal error: ${text}`);
  }

  const json = (await res.json()) as { id?: string };
  return { message: 'Notification sent', notificationId: json.id ?? null };
}

export function getSystemInfo() {
  return {
    systemInfo: {
      appVersion: process.env.APP_VERSION ?? '1.0.0',
      apiVersion: process.env.npm_package_version ?? '1.0.0',
      environment: process.env.NODE_ENV ?? 'development',
      uptime: getServerUptimeSeconds(),
    },
  };
}
