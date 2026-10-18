import type { Activity, ActivityType, Prisma, User } from '@prisma/client';
import {
  COMPLETE_ALL_MISSIONS_REWARD,
  DAILY_MISSION_TEMPLATES,
  ROADMAP_MILESTONES,
  RUN_TYPES,
  STREAK_TIMELINE,
  WALK_TYPES,
  XP_DAILY_LOGIN,
  XP_MAX_WORKOUT,
  XP_MIN_WORKOUT,
  XP_SOURCES,
  XP_WORKOUT_BASE,
  type MissionTemplate,
} from '../constants/xp';
import { computeStreak, daysAgo } from '../lib/admin-helpers';
import { levelFromLifetimeXp, levelProgress } from '../lib/xp-level';
import { prisma } from '../lib/prisma';

const TZ = process.env.CRON_TIMEZONE ?? 'Asia/Kolkata';

export type XpProgress = {
  lifetimeXp: number;
  coins: number;
  level: number;
  title: string;
  xpIntoLevel: number;
  xpForLevel: number;
  xpRemaining: number;
  currentStreak: number;
  longestStreak: number;
  achievements: number;
  workoutCount: number;
  distanceKm: number;
  moneySaved: number;
  nextRewardName: string | null;
  equippedReward: string | null;
  treeGrowthPercent: number;
};

export type WorkoutXpAward = {
  xpGained: number;
  coinsGained: number;
  missionCompleted: boolean;
  treeGrowthPercent: number;
  streakMaintained: boolean;
  leveledUp: boolean;
  previousLevel: number;
  newLevel: number;
  unlockedReward: { id: string; name: string } | null;
  progress: XpProgress;
};

function todayInTimezone(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
}

function startOfTodayInTimezone(): Date {
  const today = todayInTimezone();
  return new Date(`${today}T00:00:00`);
}

export function calculateWorkoutXp(
  type: ActivityType | string,
  steps: number,
  distanceKm: number,
  calories: number,
  durationMin = 0
): number {
  let xp = XP_WORKOUT_BASE;

  if (type === 'gym') {
    // Indoor gym: duration + calories (ignore distance/steps — often 0)
    xp += Math.round(Math.max(0, durationMin) * 3);
    xp += Math.round(calories / 10);
  } else if (WALK_TYPES.has(type)) {
    xp += Math.floor(steps / 100) * 10;
    xp += Math.round(calories / 10);
  } else if (RUN_TYPES.has(type)) {
    xp += Math.floor(steps / 100) * 15;
    xp += Math.round(calories / 10);
  } else if (type === 'cycling') {
    xp += Math.round(distanceKm * 80);
    xp += Math.round(calories / 10);
  } else {
    xp += Math.round(distanceKm * 40);
    xp += Math.round(calories / 10);
  }

  return Math.min(XP_MAX_WORKOUT, Math.max(XP_MIN_WORKOUT, xp));
}

export function calculateWorkoutCoins(
  moneySaved: number,
  calories: number,
  durationMin = 0,
  type?: string
): number {
  if (type === 'gym') {
    return Math.max(5, Math.round(calories / 10 + Math.max(0, durationMin) * 0.5));
  }
  return Math.max(5, Math.round(moneySaved * 0.5 + calories / 10));
}

function rewardForLevel(level: number) {
  return ROADMAP_MILESTONES.find((m) => m.level === level) ?? null;
}

function nextLockedReward(level: number) {
  return ROADMAP_MILESTONES.find((m) => m.level > level) ?? null;
}

async function getActivityStats(userId: string) {
  const agg = await prisma.activity.aggregate({
    where: { userId },
    _count: { id: true },
    _sum: { distanceKm: true, moneySaved: true },
  });
  return {
    workoutCount: agg._count.id,
    distanceKm: Math.round((agg._sum.distanceKm ?? 0) * 10) / 10,
    moneySaved: Math.round((agg._sum.moneySaved ?? 0) * 10) / 10,
  };
}

async function getStreaks(userId: string) {
  const activities = await prisma.activity.findMany({
    where: { userId },
    select: { createdAt: true },
    orderBy: { createdAt: 'desc' },
    take: 400,
  });
  return computeStreak(activities.map((a) => a.createdAt));
}

async function getTodayActivityTotals(userId: string) {
  const start = startOfTodayInTimezone();
  const agg = await prisma.activity.aggregate({
    where: { userId, createdAt: { gte: start } },
    _count: { id: true },
    _sum: { steps: true, distanceKm: true, calories: true },
  });
  return {
    workouts: agg._count.id,
    steps: agg._sum.steps ?? 0,
    distanceKm: agg._sum.distanceKm ?? 0,
    calories: agg._sum.calories ?? 0,
  };
}

function buildProgress(
  user: Pick<
    User,
    'lifetimeXp' | 'coins' | 'equippedReward' | 'treeGrowthPercent' | 'unlockedRewards'
  >,
  stats: { workoutCount: number; distanceKm: number; moneySaved: number },
  streaks: { current: number; longest: number }
): XpProgress {
  const prog = levelProgress(user.lifetimeXp);
  const next = nextLockedReward(prog.level);
  return {
    lifetimeXp: user.lifetimeXp,
    coins: user.coins,
    level: prog.level,
    title: prog.title,
    xpIntoLevel: prog.xpIntoLevel,
    xpForLevel: prog.xpForLevel,
    xpRemaining: prog.xpRemaining,
    currentStreak: streaks.current,
    longestStreak: streaks.longest,
    achievements: user.unlockedRewards.length,
    workoutCount: stats.workoutCount,
    distanceKm: stats.distanceKm,
    moneySaved: stats.moneySaved,
    nextRewardName: next?.reward ?? null,
    equippedReward: user.equippedReward,
    treeGrowthPercent: user.treeGrowthPercent,
  };
}

export async function getXpProgress(userId: string): Promise<XpProgress> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      lifetimeXp: true,
      coins: true,
      equippedReward: true,
      treeGrowthPercent: true,
      unlockedRewards: true,
    },
  });
  if (!user) throw new Error('User not found');

  const [stats, streaks] = await Promise.all([getActivityStats(userId), getStreaks(userId)]);
  return buildProgress(user, stats, streaks);
}

function missionProgressValue(
  template: MissionTemplate,
  totals: { workouts: number; steps: number; distanceKm: number; calories: number }
): number {
  switch (template.metric) {
    case 'steps':
      return totals.steps;
    case 'distanceKm':
      return Math.floor(totals.distanceKm);
    case 'workouts':
      return totals.workouts;
    case 'calories':
      return Math.floor(totals.calories);
    default:
      return 0;
  }
}

export async function getTodayMissions(userId: string) {
  const date = todayInTimezone();
  const [totals, stored] = await Promise.all([
    getTodayActivityTotals(userId),
    prisma.userMissionDay.findMany({ where: { userId, date } }),
  ]);
  const storedMap = new Map(stored.map((m) => [m.missionId, m]));

  const missions = DAILY_MISSION_TEMPLATES.map((template) => {
    const progress = missionProgressValue(template, totals);
    const row = storedMap.get(template.id);
    const completed = row?.completed ?? progress >= template.target;
    return {
      id: template.id,
      title: template.title,
      xpReward: template.xpReward,
      coinReward: template.coinReward,
      target: template.target,
      progress: Math.min(progress, template.target),
      rareChest: template.rareChest,
      completed,
      claimed: Boolean(row?.claimedAt),
    };
  });

  return {
    date,
    missions,
    completeAllReward: COMPLETE_ALL_MISSIONS_REWARD,
  };
}

async function syncMissionCompletion(userId: string, date: string) {
  const totals = await getTodayActivityTotals(userId);
  for (const template of DAILY_MISSION_TEMPLATES) {
    const progress = missionProgressValue(template, totals);
    const completed = progress >= template.target;
    await prisma.userMissionDay.upsert({
      where: { userId_date_missionId: { userId, date, missionId: template.id } },
      create: { userId, date, missionId: template.id, progress, completed },
      update: { progress, completed },
    });
  }
}

async function applyXpGain(
  userId: string,
  xpAmount: number,
  coinsAmount: number,
  source: 'workout' | 'daily_login' | 'daily_mission' | 'mission_claim' | 'complete_all_missions',
  activityId?: string,
  metadata?: Prisma.InputJsonValue
) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { lifetimeXp: true, coins: true, unlockedRewards: true },
  });
  if (!user) throw new Error('User not found');

  const previousLevel = levelFromLifetimeXp(user.lifetimeXp);
  const newLifetimeXp = user.lifetimeXp + xpAmount;
  const newLevel = levelFromLifetimeXp(newLifetimeXp);

  const newUnlocked = [...user.unlockedRewards];
  let unlockedReward: { id: string; name: string } | null = null;
  if (newLevel > previousLevel) {
    for (let lvl = previousLevel + 1; lvl <= newLevel; lvl++) {
      const milestone = rewardForLevel(lvl);
      if (milestone && !newUnlocked.includes(milestone.rewardId)) {
        newUnlocked.push(milestone.rewardId);
        unlockedReward = { id: milestone.rewardId, name: milestone.reward };
      }
    }
  }

  await prisma.$transaction([
    prisma.xpTransaction.create({
      data: {
        userId,
        activityId,
        source,
        xpAmount,
        coinsAmount,
        metadata: metadata ?? undefined,
      },
    }),
    prisma.user.update({
      where: { id: userId },
      data: {
        lifetimeXp: newLifetimeXp,
        coins: user.coins + coinsAmount,
        unlockedRewards: newUnlocked,
      },
    }),
  ]);

  return { previousLevel, newLevel, unlockedReward };
}

export async function awardDailyLoginXp(userId: string): Promise<boolean> {
  const date = todayInTimezone();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { lastDailyLoginXpDate: true },
  });
  if (!user || user.lastDailyLoginXpDate === date) return false;

  const existing = await prisma.xpTransaction.findFirst({
    where: { userId, source: 'daily_login', createdAt: { gte: startOfTodayInTimezone() } },
  });
  if (existing) {
    await prisma.user.update({ where: { id: userId }, data: { lastDailyLoginXpDate: date } });
    return false;
  }

  await prisma.$transaction([
    prisma.xpTransaction.create({
      data: { userId, source: 'daily_login', xpAmount: XP_DAILY_LOGIN, coinsAmount: 5 },
    }),
    prisma.user.update({
      where: { id: userId },
      data: {
        lifetimeXp: { increment: XP_DAILY_LOGIN },
        coins: { increment: 5 },
        lastDailyLoginXpDate: date,
      },
    }),
  ]);
  return true;
}

export async function awardWorkoutXp(
  userId: string,
  activity: Activity
): Promise<WorkoutXpAward | null> {
  const existing = await prisma.xpTransaction.findUnique({
    where: { activityId: activity.id },
  });
  if (existing) return null;

  const xpGained = calculateWorkoutXp(
    activity.type,
    activity.steps,
    activity.distanceKm,
    activity.calories,
    activity.durationMin
  );
  const coinsGained = calculateWorkoutCoins(
    activity.moneySaved,
    activity.calories,
    activity.durationMin,
    activity.type
  );

  const streaksBefore = await getStreaks(userId);
  const { previousLevel, newLevel, unlockedReward } = await applyXpGain(
    userId,
    xpGained,
    coinsGained,
    'workout',
    activity.id,
    { type: activity.type }
  );

  const date = todayInTimezone();
  await syncMissionCompletion(userId, date);
  const missions = await getTodayMissions(userId);
  const missionCompleted = missions.missions.some((m) => m.completed);

  const userBefore = await prisma.user.findUnique({
    where: { id: userId },
    select: { treeGrowthPercent: true },
  });
  const treeGrowthPercent = Math.min(100, (userBefore?.treeGrowthPercent ?? 0) + 5);
  await prisma.user.update({
    where: { id: userId },
    data: { treeGrowthPercent },
  });

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      lifetimeXp: true,
      coins: true,
      equippedReward: true,
      treeGrowthPercent: true,
      unlockedRewards: true,
    },
  });
  if (!user) throw new Error('User not found');

  const [streaksAfter, stats] = await Promise.all([getStreaks(userId), getActivityStats(userId)]);

  return {
    xpGained,
    coinsGained,
    missionCompleted,
    treeGrowthPercent,
    streakMaintained: streaksAfter.current >= streaksBefore.current && streaksAfter.current > 0,
    leveledUp: newLevel > previousLevel,
    previousLevel,
    newLevel,
    unlockedReward,
    progress: buildProgress(user, stats, streaksAfter),
  };
}

export async function claimMission(userId: string, missionId: string) {
  const template = DAILY_MISSION_TEMPLATES.find((m) => m.id === missionId);
  if (!template) throw new Error('Mission not found');

  const date = todayInTimezone();
  await syncMissionCompletion(userId, date);

  const row = await prisma.userMissionDay.findUnique({
    where: { userId_date_missionId: { userId, date, missionId } },
  });
  if (!row?.completed) throw new Error('Mission not completed');
  if (row.claimedAt) throw new Error('Mission already claimed');

  await applyXpGain(userId, template.xpReward, template.coinReward, 'mission_claim', undefined, {
    missionId,
  });
  await prisma.userMissionDay.update({
    where: { userId_date_missionId: { userId, date, missionId } },
    data: { claimedAt: new Date() },
  });

  return getXpProgress(userId);
}

export async function getRoadmap(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { lifetimeXp: true },
  });
  if (!user) throw new Error('User not found');
  const level = levelFromLifetimeXp(user.lifetimeXp);
  return {
    milestones: ROADMAP_MILESTONES.map((m) => ({
      level: m.level,
      title: m.title,
      reward: m.reward,
      rewardId: m.rewardId,
      unlocked: level >= m.level,
    })),
  };
}

export function getXpSources() {
  return { sources: XP_SOURCES };
}

export async function getXpStreak(userId: string) {
  const streaks = await getStreaks(userId);
  const next = STREAK_TIMELINE.find((t) => streaks.current < t.days);
  return {
    currentStreak: streaks.current,
    longestStreak: streaks.longest,
    nextReward: next?.reward ?? 'Max streak rewards unlocked',
    timeline: STREAK_TIMELINE.map((t) => ({
      days: t.days,
      label: t.label,
      unlocked: streaks.longest >= t.days,
    })),
  };
}

export async function equipReward(userId: string, rewardId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { unlockedRewards: true },
  });
  if (!user) throw new Error('User not found');

  const milestone = ROADMAP_MILESTONES.find((m) => m.rewardId === rewardId);
  if (!milestone) throw new Error('Reward not found');
  if (!user.unlockedRewards.includes(rewardId)) throw new Error('Reward not unlocked');

  await prisma.user.update({
    where: { id: userId },
    data: { equippedReward: milestone.reward },
  });
  return { equippedReward: milestone.reward };
}

export async function getXpLeaderboard(
  period: 'weekly' | 'monthly' | 'all',
  currentUserId: string,
  apiBaseUrl?: string
) {
  const now = new Date();
  let since: Date | undefined;
  if (period === 'weekly') since = daysAgo(7);
  else if (period === 'monthly') {
    since = new Date(now);
    since.setMonth(since.getMonth() - 1);
  }

  const where =
    since != null
      ? { createdAt: { gte: since } }
      : undefined;

  const grouped = await prisma.xpTransaction.groupBy({
    by: ['userId'],
    where,
    _sum: { xpAmount: true },
  });

  grouped.sort((a, b) => (b._sum.xpAmount ?? 0) - (a._sum.xpAmount ?? 0));
  const top = grouped.slice(0, 50);

  const userIds = top.map((g) => g.userId);
  const users = await prisma.user.findMany({
    where: { id: { in: userIds } },
    select: {
      id: true,
      userId: true,
      name: true,
      displayName: true,
      lifetimeXp: true,
      avatarUpdatedAt: true,
      avatarData: true,
    },
  });
  const userMap = new Map(users.map((u) => [u.id, u]));

  const entries = top.map((g, index) => {
    const u = userMap.get(g.userId);
    const xp = g._sum.xpAmount ?? 0;
    const level = levelFromLifetimeXp(u?.lifetimeXp ?? 0);
    let avatarUrl: string | null = null;
    if (apiBaseUrl && u?.avatarData && u.avatarUpdatedAt) {
      avatarUrl = `${apiBaseUrl.replace(/\/$/, '')}/users/${encodeURIComponent(u.userId)}/avatar?v=${u.avatarUpdatedAt.getTime()}`;
    }
    return {
      rank: index + 1,
      userId: u?.userId ?? g.userId,
      name: u?.displayName ?? u?.name ?? 'User',
      level,
      xp,
      countryCode: 'IN',
      weeklyChange: 0,
      isCurrentUser: g.userId === currentUserId,
      avatarUrl,
    };
  });

  return { entries, period };
}
