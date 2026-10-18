import { z } from 'zod';

export const ActivityTypeEnum = z.enum([
  'walking',
  'jogging',
  'running',
  'cycling',
  'gym',
]);

export const MuscleGroupEnum = z.enum([
  'chest',
  'back',
  'legs',
  'shoulders',
  'arms',
  'core',
  'full_body',
  'cardio',
  'hiit',
  'yoga',
  'crossfit',
  'custom',
]);

/** GPS point along the workout path (send from Flutter while tracking). */
export const routePointSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

/** Outdoor workouts may send a path; gym omits it (no min length required). */
export const routePathSchema = z.array(routePointSchema).max(10000);

/** Client workout session id for push deduplication — the same id must be used on start, progress, track, and complete. */
export const trackActivitySchema = z.object({
  id: z.string().optional(),
  userId: z.string().optional(),
  workoutSessionId: z.string().min(1, 'workoutSessionId is required'),
  type: ActivityTypeEnum,
  distanceKm: z.number().min(0, 'distanceKm must be non-negative').default(0),
  steps: z.number().int().min(0).default(0),
  durationMin: z.number().int().min(0, 'durationMin must be non-negative').default(0),
  durationSeconds: z.number().int().min(0).optional(),
  pausedDurationMin: z.number().int().min(0).default(0),
  calories: z.number().min(0),
  moneySaved: z.number().min(0).default(0),
  co2Saved: z.number().min(0).default(0),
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
  /** MoveGym fields */
  exerciseName: z.string().trim().max(120).optional(),
  muscleGroup: z
    .string()
    .trim()
    .max(40)
    .optional()
    .transform((v) => (v ? v.toLowerCase().replace(/\s+/g, '_') : v)),
  caloriesSource: z.enum(['healthConnect', 'estimated', 'manual']).optional(),
  healthConnectId: z.string().trim().max(200).optional(),
  avgHeartRate: z.number().min(0).max(300).optional(),
  maxHeartRate: z.number().min(0).max(300).optional(),
  minHeartRate: z.number().min(0).max(300).optional(),
  intensityScore: z.number().min(0).max(100).optional(),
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
