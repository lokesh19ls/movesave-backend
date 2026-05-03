import { z } from 'zod';

export const wearablePlatformSchema = z.enum(['healthConnect', 'healthKit', 'fastrack']);

export const connectWearableSchema = z.object({
  platform: wearablePlatformSchema,
  isConnected: z.boolean().default(true),
  permissionsGranted: z.boolean().default(false),
});

export const wearableSampleSchema = z.object({
  recordedAt: z.string().datetime().or(z.coerce.date()),
  sessionId: z.string().max(64).optional(),
  workoutType: z
    .enum([
      'walking',
      'jogging',
      'running',
      'cycling',
    ])
    .optional(),
  steps: z.number().int().min(0).optional(),
  distanceKm: z.number().min(0).optional(),
  calories: z.number().min(0).optional(),
  activeMinutes: z.number().int().min(0).optional(),
  heartRateBpm: z.number().int().min(0).optional(),
  spo2Percent: z.number().min(0).max(100).optional(),
  bpSystolic: z.number().int().min(0).optional(),
  bpDiastolic: z.number().int().min(0).optional(),
  sleepMinutes: z.number().int().min(0).optional(),
  source: z.string().max(100).optional(),
});

export const syncWearableSchema = z.object({
  platform: wearablePlatformSchema,
  cursor: z.string().max(255).optional(),
  samples: z.array(wearableSampleSchema).max(1000),
});

export const getWearableDataQuerySchema = z.object({
  platform: wearablePlatformSchema.optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  limit: z.coerce.number().int().min(1).max(1000).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

const workoutTypeSchema = z.enum([
  'walking',
  'jogging',
  'running',
  'cycling',
]);

export const startWorkoutSessionSchema = z.object({
  platform: wearablePlatformSchema,
  workoutType: workoutTypeSchema,
  source: z.string().max(100).optional(),
});

export const realtimeWorkoutMetricSchema = z.object({
  platform: wearablePlatformSchema,
  sessionId: z.string().trim().min(1).max(64),
  workoutType: workoutTypeSchema,
  recordedAt: z.string().datetime().or(z.coerce.date()).optional(),
  heartRateBpm: z.number().int().min(0).optional(),
  calories: z.number().min(0).optional(),
  spo2Percent: z.number().min(0).max(100).optional(),
  bpSystolic: z.number().int().min(0).optional(),
  bpDiastolic: z.number().int().min(0).optional(),
  source: z.string().max(100).optional(),
}).refine(
  (v) =>
    v.heartRateBpm !== undefined ||
    v.calories !== undefined ||
    v.spo2Percent !== undefined ||
    v.bpSystolic !== undefined ||
    v.bpDiastolic !== undefined,
  { message: 'At least one realtime vital value is required' }
);

export type ConnectWearableInput = z.infer<typeof connectWearableSchema>;
export type SyncWearableInput = z.infer<typeof syncWearableSchema>;
