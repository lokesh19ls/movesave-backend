import { z } from 'zod';
import { ActivityType } from '@prisma/client';

export const adminLoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1, 'Password is required'),
});

export const adminChangePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(6, 'Password must be at least 6 characters'),
});

export const adminUserListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().optional(),
  sortBy: z.enum(['name', 'email', 'createdAt', 'lastLoginAt']).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
  filter: z.enum(['active', 'inactive', 'verified', 'unverified']).optional(),
});

export const adminUserStatusSchema = z.object({
  isActive: z.boolean().optional(),
  status: z.enum(['active', 'inactive']).optional(),
});

export const adminUserVerifySchema = z.object({
  isVerified: z.boolean(),
});

export const adminActivityListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  type: z.enum(['walk', 'run', 'cycling']).optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
});

export const adminFeedbackListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const adminFeedbackPatchSchema = z.object({
  isResolved: z.boolean(),
});

export const adminNotificationSchema = z.object({
  title: z.string().min(1),
  message: z.string().min(1),
  target: z.enum(['all', 'android', 'ios', 'selected']),
  imageUrl: z.string().url().optional(),
  userIds: z.array(z.string()).optional(),
});

export const ACTIVITY_TYPE_GROUPS: Record<'walk' | 'run' | 'cycling', ActivityType[]> = {
  walk: ['walking', 'fastWalking', 'hiking', 'trekking'],
  run: ['running', 'jogging'],
  cycling: ['cycling'],
};

export type AdminLoginInput = z.infer<typeof adminLoginSchema>;
export type AdminChangePasswordInput = z.infer<typeof adminChangePasswordSchema>;
export type AdminNotificationInput = z.infer<typeof adminNotificationSchema>;
