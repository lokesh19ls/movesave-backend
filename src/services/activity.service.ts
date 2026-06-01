import { ActivityType, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import type { TrackActivityInput } from '../schemas/activity.schema';
import type { CustomWorkoutInput } from '../schemas/activity.schema';
import { ACTIVITY_OPTIONS } from '../constants/activity-types';

export type RoutePoint = { lat: number; lng: number };

type ActivityRow = {
  id: string;
  userId: string;
  type: ActivityType;
  distanceKm: number;
  steps: number;
  durationMin: number;
  pausedDurationMin: number;
  calories: number;
  moneySaved: number;
  co2Saved: number;
  startLat: number | null;
  startLng: number | null;
  endLat: number | null;
  endLng: number | null;
  routePath: Prisma.JsonValue | null;
  weatherTempC: number | null;
  weatherCode: number | null;
  weatherDescription: string | null;
  notes: string | null;
  rating: number | null;
  createdAt: Date;
};

function parseRoutePath(value: Prisma.JsonValue | null | undefined): RoutePoint[] {
  if (!Array.isArray(value)) return [];
  const points: RoutePoint[] = [];
  for (const item of value) {
    if (
      item &&
      typeof item === 'object' &&
      'lat' in item &&
      'lng' in item &&
      typeof (item as { lat: unknown }).lat === 'number' &&
      typeof (item as { lng: unknown }).lng === 'number'
    ) {
      points.push({
        lat: (item as { lat: number }).lat,
        lng: (item as { lng: number }).lng,
      });
    }
  }
  return points;
}

function routeSummary(routePath: Prisma.JsonValue | null | undefined) {
  const points = parseRoutePath(routePath);
  return {
    hasRoute: points.length >= 2,
    routePointCount: points.length,
  };
}

/** List item: metrics + flags; no full path (use GET /activities/detail/:id). */
export function formatActivityListItem(activity: ActivityRow) {
  const { routePath, ...rest } = activity;
  return {
    ...rest,
    ...routeSummary(routePath),
  };
}

/** Detail: includes full routePath for map polyline. */
export function formatActivityDetail(activity: ActivityRow) {
  const points = parseRoutePath(activity.routePath);
  const { routePath: _raw, ...rest } = activity;
  return {
    ...rest,
    routePath: points,
    ...routeSummary(activity.routePath),
  };
}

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
  const rows = await prisma.activity.findMany({
    where: { userId: internalId },
    orderBy: { createdAt: 'desc' },
    take: limit,
  });
  return rows.map(formatActivityListItem);
}

/** Single activity with full GPS path (owner only). */
export async function getActivityById(activityId: string, requestUserId: string) {
  const internalId = await resolveUserId(requestUserId);
  if (!internalId) return null;

  const activity = await prisma.activity.findFirst({
    where: { id: activityId, userId: internalId },
  });
  if (!activity) return null;
  return formatActivityDetail(activity);
}

export async function createActivity(input: TrackActivityInput, userIdOrHandle: string) {
  const userId = await resolveUserId(userIdOrHandle);
  if (!userId) throw new Error('User not found');
  const createdAt = input.createdAt
    ? (typeof input.createdAt === 'string' ? new Date(input.createdAt) : input.createdAt)
    : undefined;
  const pausedDurationMin = input.pausedDurationMin ?? 0;
  const activeDurationMin = Math.max(0, input.durationMin - pausedDurationMin);

  const routePoints = input.routePath ?? [];
  let startLat = input.startLat;
  let startLng = input.startLng;
  let endLat = input.endLat;
  let endLng = input.endLng;

  if (routePoints.length >= 1) {
    if (startLat == null) startLat = routePoints[0].lat;
    if (startLng == null) startLng = routePoints[0].lng;
    if (endLat == null) endLat = routePoints[routePoints.length - 1].lat;
    if (endLng == null) endLng = routePoints[routePoints.length - 1].lng;
  }

  const created = await prisma.activity.create({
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
      startLat: startLat ?? null,
      startLng: startLng ?? null,
      endLat: endLat ?? null,
      endLng: endLng ?? null,
      routePath: routePoints.length > 0 ? routePoints : undefined,
      weatherTempC: input.weatherTempC ?? null,
      weatherCode: input.weatherCode ?? null,
      weatherDescription: input.weatherDescription ?? null,
      notes: input.notes ?? null,
      rating: input.rating ?? null,
      createdAt,
    },
  });

  return formatActivityDetail(created);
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
