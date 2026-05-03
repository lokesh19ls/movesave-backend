import { ActivityType } from '@prisma/client';
import { prisma } from '../lib/prisma';
import type { TrackActivityInput } from '../schemas/activity.schema';
import type { CustomWorkoutInput } from '../schemas/activity.schema';
import { ACTIVITY_OPTIONS } from '../constants/activity-types';

/** Resolve userId (handle like "logie") or internal id to User.id */
async function resolveUserId(userIdOrHandle: string): Promise<string | null> {
  const user = await prisma.user.findFirst({
    where: { OR: [{ id: userIdOrHandle }, { userId: userIdOrHandle }] },
    select: { id: true },
  });
  return user?.id ?? null;
}

/**
 * Get activities by user. Accepts either the user's handle (userId like "logie")
 * or the internal User id (cuid). Resolves handle to id when needed.
 */
export async function getActivitiesByUser(userIdOrHandle: string, limit = 50) {
  const internalId = await resolveUserId(userIdOrHandle);
  if (!internalId) return [];
  return prisma.activity.findMany({
    where: { userId: internalId },
    orderBy: { createdAt: 'desc' },
    take: limit,
  });
}

export async function createActivity(input: TrackActivityInput, userIdOrHandle: string) {
  const userId = await resolveUserId(userIdOrHandle);
  if (!userId) throw new Error('User not found');
  const createdAt = input.createdAt
    ? (typeof input.createdAt === 'string' ? new Date(input.createdAt) : input.createdAt)
    : undefined;
  const pausedDurationMin = input.pausedDurationMin ?? 0;
  const activeDurationMin = Math.max(0, input.durationMin - pausedDurationMin);

  return prisma.activity.create({
    data: {
      userId,
      type: input.type as ActivityType,
      distanceKm: input.distanceKm,
      steps: input.steps,
      durationMin: activeDurationMin,
      pausedDurationMin,
      calories: input.calories,
      moneySaved: input.moneySaved,
      co2Saved: input.co2Saved,
      startLat: input.startLat ?? null,
      startLng: input.startLng ?? null,
      endLat: input.endLat ?? null,
      endLng: input.endLng ?? null,
      weatherTempC: input.weatherTempC ?? null,
      weatherCode: input.weatherCode ?? null,
      weatherDescription: input.weatherDescription ?? null,
      notes: input.notes ?? null,
      rating: input.rating ?? null,
      createdAt,
    },
  });
}

export async function createCustomWorkout(input: CustomWorkoutInput, userIdOrHandle: string) {
  const userId = await resolveUserId(userIdOrHandle);
  if (!userId) throw new Error('User not found');

  return prisma.customWorkout.create({
    data: {
      userId,
      name: input.name.trim(),
      description: input.description?.trim() ?? null,
      type: input.type as ActivityType,
    },
  });
}

export async function getWorkoutTypes(userId?: string) {
  if (!userId) return ACTIVITY_OPTIONS;

  const internalId = await resolveUserId(userId);
  if (!internalId) return ACTIVITY_OPTIONS;

  const custom = await prisma.customWorkout.findMany({
    where: { userId: internalId },
    orderBy: { createdAt: 'desc' },
  });

  const customMapped = custom.map((w) => ({
    workoutId: `custom:${w.id}`,
    type: w.type,
    name: w.name,
    description: w.description ?? 'Custom workout',
    showMap: true,
    isCustom: true,
  }));

  return [...ACTIVITY_OPTIONS, ...customMapped];
}
