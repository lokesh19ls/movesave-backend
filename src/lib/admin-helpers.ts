import { ActivityType } from '@prisma/client';
import { buildAvatarUrl } from './avatar-url';
import { prisma } from './prisma';

export type ChartPoint = { label: string; value: number };

export function paginated<T>(data: T[], total: number, page: number, limit: number) {
  return { data, total, page, limit };
}

export function toChartPoints(
  buckets: Map<string, number>,
  sortLabels = true
): ChartPoint[] {
  const entries = Array.from(buckets.entries());
  if (sortLabels) entries.sort(([a], [b]) => a.localeCompare(b));
  return entries.map(([label, value]) => ({ label, value: Math.round(value * 100) / 100 }));
}

export function dateKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function daysAgo(n: number): Date {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return startOfDay(d);
}

export function mapActivityTypeLabel(type: ActivityType): string {
  if (['walking', 'fastWalking', 'hiking', 'trekking'].includes(type)) return 'walk';
  if (['running', 'jogging'].includes(type)) return 'run';
  if (type === 'cycling') return 'cycling';
  if (type === 'gym') return 'gym';
  return type;
}

export function profilePictureUrl(
  apiBaseUrl: string | undefined,
  user: { userId: string; avatarUpdatedAt: Date | null; avatarData?: Buffer | null }
): string | null {
  if (!apiBaseUrl || !user.avatarData || !user.avatarUpdatedAt) return null;
  return buildAvatarUrl(apiBaseUrl, user.userId, user.avatarUpdatedAt);
}

export function computeStreak(activityDates: Date[]): { current: number; longest: number } {
  if (activityDates.length === 0) return { current: 0, longest: 0 };
  const uniqueDays = [...new Set(activityDates.map(dateKey))].sort();
  let longest = 1;
  let run = 1;
  for (let i = 1; i < uniqueDays.length; i++) {
    const prev = new Date(uniqueDays[i - 1]);
    const cur = new Date(uniqueDays[i]);
    const diff = (cur.getTime() - prev.getTime()) / 86400000;
    if (diff === 1) {
      run += 1;
      longest = Math.max(longest, run);
    } else {
      run = 1;
    }
  }

  const today = dateKey(new Date());
  const yesterday = dateKey(daysAgo(1));
  const daySet = new Set(uniqueDays);
  let current = 0;
  if (daySet.has(today)) {
    current = 1;
    let d = new Date(today);
    while (true) {
      d.setDate(d.getDate() - 1);
      if (daySet.has(dateKey(d))) current += 1;
      else break;
    }
  } else if (daySet.has(yesterday)) {
    current = 1;
    let d = new Date(yesterday);
    while (true) {
      d.setDate(d.getDate() - 1);
      if (daySet.has(dateKey(d))) current += 1;
      else break;
    }
  }

  return { current, longest };
}

export type UserActivityStats = {
  totalDistance: number;
  totalMoneySaved: number;
  totalCo2Saved: number;
  caloriesBurned: number;
  totalWalks: number;
  totalRuns: number;
  totalCycling: number;
  lastActive: Date | null;
};

export async function aggregateUserStats(userIds: string[]): Promise<Map<string, UserActivityStats>> {
  const map = new Map<string, UserActivityStats>();
  if (userIds.length === 0) return map;

  const totals = await prisma.activity.groupBy({
    by: ['userId'],
    where: { userId: { in: userIds } },
    _sum: { distanceKm: true, moneySaved: true, co2Saved: true, calories: true },
    _count: { _all: true },
  });

  const typeRows = await prisma.activity.findMany({
    where: { userId: { in: userIds } },
    select: { userId: true, type: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
  });

  const typeCounts = new Map<string, { walks: number; runs: number; cycling: number; lastActive: Date | null }>();
  for (const row of typeRows) {
    const cur = typeCounts.get(row.userId) ?? { walks: 0, runs: 0, cycling: 0, lastActive: null };
    if (!cur.lastActive) cur.lastActive = row.createdAt;
    const label = mapActivityTypeLabel(row.type);
    if (label === 'walk') cur.walks += 1;
    else if (label === 'run') cur.runs += 1;
    else if (label === 'cycling') cur.cycling += 1;
    typeCounts.set(row.userId, cur);
  }

  for (const t of totals) {
    const types = typeCounts.get(t.userId);
    map.set(t.userId, {
      totalDistance: Math.round((t._sum.distanceKm ?? 0) * 100) / 100,
      totalMoneySaved: Math.round((t._sum.moneySaved ?? 0) * 100) / 100,
      totalCo2Saved: Math.round((t._sum.co2Saved ?? 0) * 100) / 100,
      caloriesBurned: Math.round((t._sum.calories ?? 0) * 100) / 100,
      totalWalks: types?.walks ?? 0,
      totalRuns: types?.runs ?? 0,
      totalCycling: types?.cycling ?? 0,
      lastActive: types?.lastActive ?? null,
    });
  }

  for (const id of userIds) {
    if (!map.has(id)) {
      map.set(id, {
        totalDistance: 0,
        totalMoneySaved: 0,
        totalCo2Saved: 0,
        caloriesBurned: 0,
        totalWalks: 0,
        totalRuns: 0,
        totalCycling: 0,
        lastActive: null,
      });
    }
  }

  return map;
}
