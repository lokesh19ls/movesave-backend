import { z } from 'zod';

export const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  name: z.string().min(1, 'Name is required'),
  userId: z
    .string()
    .min(3, 'userId must be at least 3 characters')
    .max(30, 'userId must be at most 30 characters')
    .regex(/^[a-zA-Z0-9_-]+$/, 'userId can only contain letters, numbers, underscore and hyphen'),
  hasBike: z.boolean().optional(),
  hasCar: z.boolean().optional(),
  // Legacy: vehicleType maps to hasBike/hasCar for backward compatibility
  vehicleType: z.enum(['bike', 'car']).optional(),
});

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1, 'Password is required'),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
