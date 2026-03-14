import { z } from 'zod';

export const wearablePlatformSchema = z.enum(['healthConnect', 'healthKit']);

export const connectWearableSchema = z.object({
  platform: wearablePlatformSchema,
  isConnected: z.boolean().default(true),
  permissionsGranted: z.boolean().default(false),
});

export const wearableSampleSchema = z.object({
  recordedAt: z.string().datetime().or(z.coerce.date()),
  steps: z.number().int().min(0).optional(),
  distanceKm: z.number().min(0).optional(),
  calories: z.number().min(0).optional(),
  activeMinutes: z.number().int().min(0).optional(),
  heartRateBpm: z.number().int().min(0).optional(),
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

export type ConnectWearableInput = z.infer<typeof connectWearableSchema>;
export type SyncWearableInput = z.infer<typeof syncWearableSchema>;
