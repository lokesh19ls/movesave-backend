import { Router } from 'express';
import { getUserByPhone, login, register, resetPasswordByPhone } from '../services/auth.service';
import { sendPhoneOtp, verifyPhoneOtp } from '../services/otp.service';
import {
  forgotPasswordResetSchema,
  forgotPasswordSendOtpSchema,
  loginSchema,
  registerSchema,
  sendPhoneOtpSchema,
  verifyPhoneOtpSchema,
} from '../schemas/auth.schema';
import { ZodError } from 'zod';

const router = Router();

router.post('/otp/send', async (req, res) => {
  try {
    const parsed = sendPhoneOtpSchema.parse(req.body);
    const result = await sendPhoneOtp(parsed.phone);
    res.status(200).json({
      message: 'OTP sent',
      status: result.status,
      channel: result.channel,
      to: result.to,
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
    if (error instanceof Error) {
      res.status(500).json({ error: error.message });
      return;
    }
    res.status(500).json({ error: 'Failed to send OTP' });
  }
});

router.post('/otp/verify', async (req, res) => {
  try {
    const parsed = verifyPhoneOtpSchema.parse(req.body);
    const result = await verifyPhoneOtp(parsed.phone, parsed.code);
    if (!result.valid) {
      res.status(400).json({ error: 'Invalid or expired OTP code', status: result.status });
      return;
    }
    res.status(200).json({ message: 'Phone verified', verified: true });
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
    if (error instanceof Error) {
      res.status(500).json({ error: error.message });
      return;
    }
    res.status(500).json({ error: 'Failed to verify OTP' });
  }
});

router.post('/forgot-password/send-otp', async (req, res) => {
  try {
    const parsed = forgotPasswordSendOtpSchema.parse(req.body);
    const phone = parsed.phone;
    const user = await getUserByPhone(phone);

    // Avoid account enumeration: same response whether user exists or not.
    if (user?.phone) {
      await sendPhoneOtp(phone);
    }

    res.status(200).json({ message: 'If this phone is registered, OTP has been sent' });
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
    if (error instanceof Error) {
      res.status(500).json({ error: error.message });
      return;
    }
    res.status(500).json({ error: 'Failed to send OTP' });
  }
});

router.post('/forgot-password/reset', async (req, res) => {
  try {
    const parsed = forgotPasswordResetSchema.parse(req.body);
    const result = await verifyPhoneOtp(parsed.phone, parsed.code);
    if (!result.valid) {
      res.status(400).json({ error: 'Invalid or expired OTP code' });
      return;
    }
    await resetPasswordByPhone(parsed.phone, parsed.newPassword);
    res.status(200).json({ message: 'Password reset successful' });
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
    if (error instanceof Error && error.message === 'User not found') {
      res.status(400).json({ error: 'Invalid request' });
      return;
    }
    if (error instanceof Error) {
      res.status(500).json({ error: error.message });
      return;
    }
    res.status(500).json({ error: 'Failed to reset password' });
  }
});

router.post('/register', async (req, res) => {
  try {
    const parsed = registerSchema.parse(req.body);
    const result = await register(parsed);
    res.status(201).json(result);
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
    res.json(result);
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
