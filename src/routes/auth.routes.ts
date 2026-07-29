import { Router } from 'express';
import { getUserByPhone, login, register, resetPasswordByPhone } from '../services/auth.service';
import { verifyOtpAccessToken, verifyPhoneOtp } from '../services/otp.service';
import { buildAvatarUrl, getApiBaseUrl } from '../lib/avatar-url';
import {
  forgotPasswordResetSchema,
  forgotPasswordSendOtpSchema,
  loginSchema,
  pickAccessToken,
  registerSchema,
  sendPhoneOtpSchema,
  verifyOtpAccessTokenSchema,
  verifyPhoneOtpSchema,
} from '../schemas/auth.schema';
import { ZodError } from 'zod';

const router = Router();

const OTP_CLIENT_MESSAGE =
  'Send OTP from the app using MSG91 Flutter SDK (OTPWidget.sendOTP). Server-side SMS is disabled to avoid IP blocks.';

function withAvatarUrl<T extends { userId: string; avatarUpdatedAt?: Date | null }>(
  req: { protocol: string; get: (name: string) => string | undefined },
  user: T
) {
  const { avatarUpdatedAt, ...rest } = user;
  const baseUrl = getApiBaseUrl(req as import('express').Request);
  return {
    ...rest,
    avatarUrl: buildAvatarUrl(baseUrl, user.userId, avatarUpdatedAt ?? null),
  };
}

function handleOtpError(res: import('express').Response, error: unknown, fallback: string) {
  if (error instanceof ZodError) {
    res.status(400).json({
      error: 'Validation failed',
      details: error.errors.map((e) => ({
        path: e.path.join('.'),
        message: e.message,
      })),
    });
    return;
  }
  if (error instanceof Error) {
    if (error.message === 'OTP_CLIENT_SIDE') {
      res.status(400).json({ error: OTP_CLIENT_MESSAGE, code: 'OTP_CLIENT_SIDE' });
      return;
    }
    if (error.message === 'MSG91_AUTH_KEY not configured' || error.message.includes('MSG91 auth key')) {
      res.status(503).json({ error: 'OTP verification not configured on server', code: 'MSG91_NOT_CONFIGURED' });
      return;
    }
    if (error.message === 'MSG91_IP_BLOCKED') {
      res.status(503).json({
        error: 'SMS provider blocked server IP. Use MSG91 Flutter SDK on device.',
        code: 'MSG91_IP_BLOCKED',
      });
      return;
    }
    res.status(500).json({ error: error.message });
    return;
  }
  res.status(500).json({ error: fallback });
}

/** Legacy — OTP is sent on-device via sendotp_flutter_sdk. */
router.post('/otp/send', async (req, res) => {
  try {
    sendPhoneOtpSchema.parse(req.body);
    res.status(400).json({
      error: OTP_CLIENT_MESSAGE,
      code: 'OTP_CLIENT_SIDE',
    });
  } catch (error) {
    handleOtpError(res, error, 'Failed to send OTP');
  }
});

/** Verify phone after MSG91 Flutter SDK verifyOTP (accessToken) or legacy phone+code. */
router.post('/otp/verify', async (req, res) => {
  try {
    const parsed = verifyPhoneOtpSchema.parse(req.body);
    const token = pickAccessToken(parsed);

    if (token) {
      const result = await verifyOtpAccessToken(token);
      if (!result.valid) {
        res.status(400).json({ error: result.message ?? 'Invalid access token', verified: false });
        return;
      }
      res.status(200).json({
        message: 'Phone verified',
        verified: true,
        identifier: result.identifier ?? null,
      });
      return;
    }

    const result = await verifyPhoneOtp(parsed.phone!, parsed.code!);
    if (!result.valid) {
      res.status(400).json({
        error: 'Invalid or expired OTP. Use MSG91 Flutter SDK and send accessToken.',
        status: result.status,
      });
      return;
    }
    res.status(200).json({ message: 'Phone verified', verified: true });
  } catch (error) {
    handleOtpError(res, error, 'Failed to verify OTP');
  }
});

/** Explicit server-side access-token verification (MSG91 docs). */
router.post('/otp/verify-access-token', async (req, res) => {
  try {
    const parsed = verifyOtpAccessTokenSchema.parse(req.body);
    const token = pickAccessToken(parsed);
    const result = await verifyOtpAccessToken(token);
    if (!result.valid) {
      res.status(400).json({ error: result.message ?? 'Invalid access token', verified: false });
      return;
    }
    res.status(200).json({
      message: 'Phone verified',
      verified: true,
      identifier: result.identifier ?? null,
    });
  } catch (error) {
    handleOtpError(res, error, 'Failed to verify access token');
  }
});

/** Check phone is registered; client sends OTP via Flutter SDK. */
router.post('/forgot-password/send-otp', async (req, res) => {
  try {
    const parsed = forgotPasswordSendOtpSchema.parse(req.body);
    await getUserByPhone(parsed.phone);
    res.status(200).json({
      message: 'If this phone is registered, use MSG91 SDK to send OTP on device',
      code: 'OTP_CLIENT_SIDE',
    });
  } catch (error) {
    handleOtpError(res, error, 'Failed to process request');
  }
});

router.post('/forgot-password/reset', async (req, res) => {
  try {
    const parsed = forgotPasswordResetSchema.parse(req.body);
    const token = pickAccessToken(parsed);

    if (token) {
      const result = await verifyOtpAccessToken(token);
      if (!result.valid) {
        res.status(400).json({ error: result.message ?? 'Invalid access token' });
        return;
      }
      if (!result.identifier) {
        res.status(400).json({ error: 'Could not resolve verified phone from access token' });
        return;
      }
      const user = await getUserByPhone(result.identifier);
      if (!user) {
        res.status(400).json({ error: 'Invalid request' });
        return;
      }
      await resetPasswordByPhone(user.phone ?? result.identifier, parsed.newPassword);
      res.status(200).json({ message: 'Password reset successful' });
      return;
    }

    const result = await verifyPhoneOtp(parsed.phone!, parsed.code!);
    if (!result.valid) {
      res.status(400).json({
        error: 'Invalid or expired OTP. Use MSG91 Flutter SDK and send accessToken.',
      });
      return;
    }
    await resetPasswordByPhone(parsed.phone!, parsed.newPassword);
    res.status(200).json({ message: 'Password reset successful' });
  } catch (error) {
    if (error instanceof Error && error.message === 'User not found') {
      res.status(400).json({ error: 'Invalid request' });
      return;
    }
    handleOtpError(res, error, 'Failed to reset password');
  }
});

router.post('/register', async (req, res) => {
  try {
    const parsed = registerSchema.parse(req.body);
    const result = await register(parsed);
    res.status(201).json({
      token: result.token,
      user: withAvatarUrl(req, result.user),
    });
  } catch (error) {
    if (error instanceof ZodError) {
      res.status(400).json({
        error: 'Validation failed',
        details: error.errors.map((e) => ({
          path: e.path.join('.'),
          message: e.message,
        })),
      });
      return;
    }
    if (
      error instanceof Error &&
      (error.message === 'Email already registered' ||
        error.message === 'Phone already registered' ||
        error.message === 'userId is not available')
    ) {
      res.status(409).json({ error: error.message });
      return;
    }
    console.error('Register error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/login', async (req, res) => {
  try {
    const parsed = loginSchema.parse(req.body);
    const result = await login(parsed);
    res.json({
      token: result.token,
      user: withAvatarUrl(req, result.user),
    });
  } catch (error) {
    if (error instanceof ZodError) {
      res.status(400).json({
        error: 'Validation failed',
        details: error.errors.map((e) => ({
          path: e.path.join('.'),
          message: e.message,
        })),
      });
      return;
    }
    if (error instanceof Error && error.message === 'Invalid email or password') {
      res.status(401).json({ error: error.message });
      return;
    }
    console.error('Login error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/logout', (_req, res) => {
  res.status(200).json({ message: 'Logged out' });
});

export default router;
