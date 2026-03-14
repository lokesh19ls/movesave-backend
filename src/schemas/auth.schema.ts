import { z } from 'zod';

export const registerSchema = z.object({
  email: z.string().email(),
  phone: z
    .string()
    .min(8, 'Phone number is required')
    .max(20, 'Phone number is too long')
    .regex(/^[+]?[0-9]{8,20}$/, 'Phone must be digits and optional leading +'),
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

export const sendPhoneOtpSchema = z.object({
  phone: z
    .string()
    .min(8, 'Phone number is required')
    .max(20, 'Phone number is too long')
    .regex(/^[+]?[0-9]{8,20}$/, 'Phone must be digits and optional leading +'),
});

export const verifyPhoneOtpSchema = z.object({
  phone: z
    .string()
    .min(8, 'Phone number is required')
    .max(20, 'Phone number is too long')
    .regex(/^[+]?[0-9]{8,20}$/, 'Phone must be digits and optional leading +'),
  code: z
    .string()
    .min(4, 'OTP code is required')
    .max(10, 'OTP code is invalid')
    .regex(/^[0-9]+$/, 'OTP code must be numeric'),
});

export const forgotPasswordSendOtpSchema = sendPhoneOtpSchema;

export const forgotPasswordResetSchema = z.object({
  phone: z
    .string()
    .min(8, 'Phone number is required')
    .max(20, 'Phone number is too long')
    .regex(/^[+]?[0-9]{8,20}$/, 'Phone must be digits and optional leading +'),
  code: z
    .string()
    .min(4, 'OTP code is required')
    .max(10, 'OTP code is invalid')
    .regex(/^[0-9]+$/, 'OTP code must be numeric'),
  newPassword: z.string().min(6, 'Password must be at least 6 characters'),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type SendPhoneOtpInput = z.infer<typeof sendPhoneOtpSchema>;
export type VerifyPhoneOtpInput = z.infer<typeof verifyPhoneOtpSchema>;
export type ForgotPasswordSendOtpInput = z.infer<typeof forgotPasswordSendOtpSchema>;
export type ForgotPasswordResetInput = z.infer<typeof forgotPasswordResetSchema>;
