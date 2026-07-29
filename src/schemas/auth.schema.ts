import { z } from 'zod';

const phoneField = z
  .string()
  .min(8, 'Phone number is required')
  .max(20, 'Phone number is too long')
  .regex(/^[+]?[0-9]{8,20}$/, 'Phone must be digits and optional leading +');

const otpCodeField = z
  .string()
  .min(4, 'OTP code is required')
  .max(10, 'OTP code is invalid')
  .regex(/^[0-9]+$/, 'OTP code must be numeric');

const accessTokenField = z.string().min(1, 'Access token is required');

export const registerSchema = z.object({
  email: z.string().email(),
  phone: phoneField,
  password: z.string().min(6, 'Password must be at least 6 characters'),
  name: z.string().min(1, 'Name is required'),
  userId: z
    .string()
    .min(3, 'userId must be at least 3 characters')
    .max(30, 'userId must be at most 30 characters')
    .regex(/^[a-zA-Z0-9_-]+$/, 'userId can only contain letters, numbers, underscore and hyphen'),
  hasBike: z.boolean().optional(),
  hasCar: z.boolean().optional(),
  vehicleType: z.enum(['bike', 'car']).optional(),
});

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1, 'Password is required'),
});

/** Client sends OTP via MSG91 Flutter SDK — body kept for phone validation only. */
export const sendPhoneOtpSchema = z
  .object({
    phone: phoneField.optional(),
    phoneNumber: phoneField.optional(),
  })
  .refine((d) => d.phone ?? d.phoneNumber, { message: 'Phone number is required' })
  .transform((d) => ({ phone: (d.phone ?? d.phoneNumber)! }));

/** Prefer accessToken from Flutter SDK verifyOTP; legacy phone+code still accepted. */
export const verifyPhoneOtpSchema = z
  .object({
    phone: phoneField.optional(),
    code: otpCodeField.optional(),
    accessToken: accessTokenField.optional(),
    access_token: accessTokenField.optional(),
  })
  .refine(
    (d) => d.accessToken ?? d.access_token ?? (d.phone && d.code),
    { message: 'Provide accessToken (from MSG91 SDK) or phone and code' }
  );

export const verifyOtpAccessTokenSchema = z.object({
  accessToken: accessTokenField.optional(),
  access_token: accessTokenField.optional(),
}).refine((d) => d.accessToken ?? d.access_token, {
  message: 'accessToken is required',
});

export const forgotPasswordSendOtpSchema = sendPhoneOtpSchema;

export const forgotPasswordResetSchema = z
  .object({
    phone: phoneField.optional(),
    code: otpCodeField.optional(),
    accessToken: accessTokenField.optional(),
    access_token: accessTokenField.optional(),
    newPassword: z.string().min(6, 'Password must be at least 6 characters'),
  })
  .refine(
    (d) => d.accessToken ?? d.access_token ?? (d.phone && d.code),
    { message: 'Provide accessToken (from MSG91 SDK) or phone and code' }
  );

export function pickAccessToken(body: {
  accessToken?: string;
  access_token?: string;
}): string {
  return body.accessToken ?? body.access_token ?? '';
}

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type SendPhoneOtpInput = z.infer<typeof sendPhoneOtpSchema>;
export type VerifyPhoneOtpInput = z.infer<typeof verifyPhoneOtpSchema>;
export type ForgotPasswordSendOtpInput = z.infer<typeof forgotPasswordSendOtpSchema>;
export type ForgotPasswordResetInput = z.infer<typeof forgotPasswordResetSchema>;
