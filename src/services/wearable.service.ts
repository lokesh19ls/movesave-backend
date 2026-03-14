import { prisma } from '../lib/prisma';
import type { ConnectWearableInput, SyncWearableInput } from '../schemas/wearable.schema';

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
    recordedAt: typeof s.recordedAt === 'string' ? new Date(s.recordedAt) : s.recordedAt,
    steps: s.steps ?? null,
    distanceKm: s.distanceKm ?? null,
    calories: s.calories ?? null,
    activeMinutes: s.activeMinutes ?? null,
    heartRateBpm: s.heartRateBpm ?? null,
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
  opts: { platform?: 'healthConnect' | 'healthKit'; from?: string; to?: string; limit?: number; offset?: number }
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
