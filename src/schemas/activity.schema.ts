import { z } from 'zod';

export const ActivityTypeEnum = z.enum([
  'walking',
  'jogging',
  'running',
  'cycling',
]);

/** GPS point along the workout path (send from Flutter while tracking). */
export const routePointSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

export const routePathSchema = z.array(routePointSchema).min(2).max(10000);

/** Client workout session id for push deduplication — the same id must be used on start, progress, track, and complete. */
export const trackActivitySchema = z.object({
  id: z.string().optional(),
  userId: z.string().optional(),
  workoutSessionId: z.string().min(1, 'workoutSessionId is required'),
  type: ActivityTypeEnum,
  distanceKm: z.number().min(0, 'distanceKm must be positive'),
  steps: z.number().int().min(0).default(0),
  durationMin: z.number().int().min(0, 'durationMin must be non-negative'),
  pausedDurationMin: z.number().int().min(0).default(0),
  calories: z.number().min(0),
  moneySaved: z.number().min(0),
  co2Saved: z.number().min(0),
  startLat: z.number().optional(),
  startLng: z.number().optional(),
  endLat: z.number().optional(),
  endLng: z.number().optional(),
  routePath: routePathSchema.optional(),
  createdAt: z.string().datetime().optional().or(z.coerce.date()).optional(),
  weatherTempC: z.number().optional(),
  weatherCode: z.number().int().optional(),
  weatherDescription: z.string().optional(),
  notes: z.string().optional(),
  rating: z.number().int().min(1).max(5).optional(),
});

export type TrackActivityInput = z.infer<typeof trackActivitySchema>;

export const activityStartSchema = z.object({
  sessionId: z.string().min(1, 'sessionId is required'),
});

export const activityProgressSchema = z.object({
  sessionId: z.string().min(1, 'sessionId is required'),
  distanceKm: z.number().min(0),
  durationMin: z.number().int().min(0),
  type: z.string().optional(),
});

export const customWorkoutSchema = z.object({
  name: z.string().min(1, 'name is required').max(80),
  description: z.string().max(240).optional(),
  type: ActivityTypeEnum.default('running'),
});

export type CustomWorkoutInput = z.infer<typeof customWorkoutSchema>;
