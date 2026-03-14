import { z } from 'zod';

export const ActivityTypeEnum = z.enum([
  'walking', 'running', 'jogging', 'cycling', 'hiking',
  'stairClimbing', 'skippingRope', 'rowing', 'elliptical', 'swimming',
  'trekking', 'fastWalking', 'pushUps', 'squats',
]);

export const trackActivitySchema = z.object({
  id: z.string().optional(),
  userId: z.string().optional(),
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
  createdAt: z.string().datetime().optional().or(z.coerce.date()).optional(),
  weatherTempC: z.number().optional(),
  weatherCode: z.number().int().optional(),
  weatherDescription: z.string().optional(),
  notes: z.string().optional(),
  rating: z.number().int().min(1).max(5).optional(),
});

export type TrackActivityInput = z.infer<typeof trackActivitySchema>;

export const activityProgressSchema = z.object({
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
