import { z } from 'zod';
import {
  CHECKIN_INTERVALS,
  EMERGENCY_RELATIONSHIPS,
  MAX_EMERGENCY_CONTACTS,
  SAFETY_WORKOUT_TYPES,
} from '../constants/safety';

export const emergencyRelationshipSchema = z.enum(EMERGENCY_RELATIONSHIPS);

export const createEmergencyContactSchema = z.object({
  name: z.string().trim().min(1, 'name is required').max(80),
  relationship: emergencyRelationshipSchema,
  phoneNumber: z
    .string()
    .trim()
    .regex(/^[+]?[0-9]{8,20}$/, 'phoneNumber must be digits with optional leading +'),
});

export const updateEmergencyContactSchema = createEmergencyContactSchema;

export const createSafetySessionSchema = z.object({
  workoutId: z.string().min(1),
  workoutType: z.enum(SAFETY_WORKOUT_TYPES),
  /** @deprecated Live tracking removed; kept for app compatibility. Defaults to false. */
  liveSharingEnabled: z.boolean().optional().default(false),
  checkinInterval: z
    .number()
    .int()
    .refine((v) => (CHECKIN_INTERVALS as readonly number[]).includes(v), {
      message: 'checkinInterval must be 0, 15, 30, or 60',
    }),
  guardianIds: z.array(z.string().min(1)).max(MAX_EMERGENCY_CONTACTS),
});

export const safetyCheckInSchema = z.object({
  status: z.literal('safe'),
});

export const sosSchema = z.object({
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
});

export type CreateEmergencyContactInput = z.infer<typeof createEmergencyContactSchema>;
export type UpdateEmergencyContactInput = z.infer<typeof updateEmergencyContactSchema>;
export type CreateSafetySessionInput = z.infer<typeof createSafetySessionSchema>;
export type SosInput = z.infer<typeof sosSchema>;
