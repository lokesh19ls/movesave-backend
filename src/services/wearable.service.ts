import { prisma } from '../lib/prisma';
import type { ConnectWearableInput, SyncWearableInput } from '../schemas/wearable.schema';
import { randomUUID } from 'crypto';
import type { ActivityType, WearablePlatform } from '@prisma/client';

export async function connectWearable(userId: string, input: ConnectWearableInput) {
  return prisma.wearableConnection.upsert({
    where: {
      userId_platform: {
        userId,
        platform: input.platform,
      },
    },
    update: {
      isConnected: input.isConnected,
      permissionsGranted: input.permissionsGranted,
    },
    create: {
      userId,
      platform: input.platform,
      isConnected: input.isConnected,
      permissionsGranted: input.permissionsGranted,
    },
  });
}

export async function getWearableConnections(userId: string) {
  return prisma.wearableConnection.findMany({
    where: { userId },
    orderBy: { createdAt: 'asc' },
  });
}

export async function syncWearableData(userId: string, input: SyncWearableInput) {
  const recordedSamples = input.samples.map((s) => ({
    userId,
    platform: input.platform,
    sessionId: s.sessionId ?? null,
    workoutType: s.workoutType ?? null,
    recordedAt: typeof s.recordedAt === 'string' ? new Date(s.recordedAt) : s.recordedAt,
    steps: s.steps ?? null,
    distanceKm: s.distanceKm ?? null,
    calories: s.calories ?? null,
    activeMinutes: s.activeMinutes ?? null,
    heartRateBpm: s.heartRateBpm ?? null,
    spo2Percent: s.spo2Percent ?? null,
    bpSystolic: s.bpSystolic ?? null,
    bpDiastolic: s.bpDiastolic ?? null,
    sleepMinutes: s.sleepMinutes ?? null,
    source: s.source ?? null,
  }));

  const created = await prisma.wearableMetricSample.createMany({
    data: recordedSamples,
  });

  await prisma.wearableConnection.upsert({
    where: {
      userId_platform: { userId, platform: input.platform },
    },
    update: {
      isConnected: true,
      permissionsGranted: true,
      lastSyncAt: new Date(),
      lastSyncCursor: input.cursor,
    },
    create: {
      userId,
      platform: input.platform,
      isConnected: true,
      permissionsGranted: true,
      lastSyncAt: new Date(),
      lastSyncCursor: input.cursor,
    },
  });

  return { inserted: created.count };
}

export async function getWearableData(
  userId: string,
  opts: {
    platform?: 'healthConnect' | 'healthKit' | 'fastrack';
    from?: string;
    to?: string;
    limit?: number;
    offset?: number;
  }
) {
  const where = {
    userId,
    ...(opts.platform ? { platform: opts.platform } : {}),
    ...(opts.from || opts.to
      ? {
          recordedAt: {
            ...(opts.from ? { gte: new Date(opts.from) } : {}),
            ...(opts.to ? { lte: new Date(opts.to) } : {}),
          },
        }
      : {}),
  };

  return prisma.wearableMetricSample.findMany({
    where,
    orderBy: { recordedAt: 'desc' },
    take: opts.limit ?? 200,
    skip: opts.offset ?? 0,
  });
}

export async function startWorkoutSession(
  userId: string,
  input: {
    platform: 'healthConnect' | 'healthKit' | 'fastrack';
    workoutType: ActivityType;
    source?: string;
  }
) {
  const sessionId = randomUUID();

  await prisma.wearableConnection.upsert({
    where: { userId_platform: { userId, platform: input.platform } },
    update: {
      isConnected: true,
      permissionsGranted: true,
      lastSyncAt: new Date(),
    },
    create: {
      userId,
      platform: input.platform,
      isConnected: true,
      permissionsGranted: true,
      lastSyncAt: new Date(),
    },
  });

  await prisma.wearableMetricSample.create({
    data: {
      userId,
      platform: input.platform,
      sessionId,
      workoutType: input.workoutType,
      source: input.source ?? 'watch',
      recordedAt: new Date(),
    },
  });

  return { sessionId };
}

export async function ingestRealtimeWorkoutMetric(
  userId: string,
  input: {
    platform: 'healthConnect' | 'healthKit' | 'fastrack';
    sessionId: string;
    workoutType: ActivityType;
    recordedAt?: string | Date;
    heartRateBpm?: number;
    calories?: number;
    spo2Percent?: number;
    bpSystolic?: number;
    bpDiastolic?: number;
    source?: string;
  }
) {
  const sessionExists = await prisma.wearableMetricSample.findFirst({
    where: {
      userId,
      sessionId: input.sessionId.trim(),
      workoutType: input.workoutType,
    },
    select: { id: true },
  });
  if (!sessionExists) {
    throw new Error('Workout session not found');
  }

  return prisma.wearableMetricSample.create({
    data: {
      userId,
      platform: input.platform,
      sessionId: input.sessionId.trim(),
      workoutType: input.workoutType,
      recordedAt: input.recordedAt
        ? typeof input.recordedAt === 'string'
          ? new Date(input.recordedAt)
          : input.recordedAt
        : new Date(),
      heartRateBpm: input.heartRateBpm ?? null,
      calories: input.calories ?? null,
      spo2Percent: input.spo2Percent ?? null,
      bpSystolic: input.bpSystolic ?? null,
      bpDiastolic: input.bpDiastolic ?? null,
      source: input.source ?? 'watch',
    },
  });
}

export async function getLatestWorkoutMetrics(userId: string, sessionId: string, limit = 30) {
  const cleanedSessionId = sessionId.trim();
  const size = Math.min(limit, 200);

  const nonNullVitals = await prisma.wearableMetricSample.findMany({
    where: {
      userId,
      sessionId: cleanedSessionId,
      OR: [
        { heartRateBpm: { not: null } },
        { calories: { not: null } },
        { spo2Percent: { not: null } },
        { bpSystolic: { not: null } },
        { bpDiastolic: { not: null } },
      ],
    },
    orderBy: [{ recordedAt: 'desc' }, { createdAt: 'desc' }],
    take: size,
  });
  if (nonNullVitals.length > 0) {
    return nonNullVitals;
  }

  return prisma.wearableMetricSample.findMany({
    where: { userId, sessionId: cleanedSessionId },
    orderBy: [{ recordedAt: 'desc' }, { createdAt: 'desc' }],
    take: size,
  });
}

export async function getWearableProvidersStatus(userId: string) {
  const supported: WearablePlatform[] = ['healthConnect', 'healthKit', 'fastrack'];
  const connections = await prisma.wearableConnection.findMany({
    where: { userId },
    select: {
      platform: true,
      isConnected: true,
      permissionsGranted: true,
      lastSyncAt: true,
    },
  });
  const byPlatform = new Map(connections.map((c) => [c.platform, c]));
  return supported.map((platform) => {
    const c = byPlatform.get(platform);
    return {
      platform,
      supported: true,
      connected: c?.isConnected ?? false,
      permissionsGranted: c?.permissionsGranted ?? false,
      lastSyncAt: c?.lastSyncAt ?? null,
    };
  });
}
