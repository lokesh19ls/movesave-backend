import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthRequest } from '../middleware/auth.middleware';
import * as pushService from '../services/push.service';

const router = Router();

const registerSchema = z.object({
  playerId: z.string().min(1, 'playerId is required'),
});

const reminderSchema = z.object({
  enabled: z.boolean(),
  time: z
    .string()
    .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'time must be HH:mm (24h)')
    .optional(),
});

/** Register OneSignal player ID for the authenticated user. Call this after OneSignal SDK initializes. */
router.post('/register', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { playerId } = registerSchema.parse(req.body);
    await pushService.registerPlayerId(req.userId!, playerId);
    res.json({ ok: true });
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: err.errors[0]?.message ?? 'Invalid input' });
      return;
    }
    if (err instanceof Error && err.message === 'User not found') {
      res.status(404).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Failed to register push' });
  }
});

/** Get workout reminder settings for authenticated user. */
router.get('/reminder', requireAuth, async (req: AuthRequest, res) => {
  try {
    const settings = await pushService.getWorkoutReminder(req.userId!);
    res.json(settings);
  } catch (err) {
    if (err instanceof Error && err.message === 'User not found') {
      res.status(404).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Failed to load reminder settings' });
  }
});

/** Save workout reminder settings for authenticated user. */
router.post('/reminder', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = reminderSchema.parse(req.body);
    if (parsed.enabled && !parsed.time) {
      res.status(400).json({ error: 'time is required when enabled is true' });
      return;
    }
    const settings = await pushService.setWorkoutReminder(req.userId!, {
      enabled: parsed.enabled,
      time: parsed.time ?? null,
    });
    res.json(settings);
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: err.errors[0]?.message ?? 'Invalid input' });
      return;
    }
    if (err instanceof Error && err.message === 'User not found') {
      res.status(404).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Failed to save reminder settings' });
  }
});

/** Get all notifications for authenticated user. */
router.get('/notifications', requireAuth, async (req: AuthRequest, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit as string, 10) || 50, 100);
    const offset = Math.max(parseInt(req.query.offset as string, 10) || 0, 0);
    const notifications = await pushService.getNotificationsForUser(req.userId!, limit, offset);
    res.json(notifications);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load notifications' });
  }
});

/** Manually trigger daily motivation. In production, set CRON_SECRET and pass X-Cron-Secret header. */
router.post('/send-daily', async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers['x-cron-secret'] !== secret) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  try {
    const { sent, count } = await pushService.sendDailyMotivationToAll();
    res.json({ ok: sent, count });
  } catch (err) {
    res.status(500).json({ error: 'Failed to send' });
  }
});

/** Manually trigger daily savings summary. In production, set CRON_SECRET. */
router.post('/send-daily-summary', async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers['x-cron-secret'] !== secret) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  try {
    const { sent } = await pushService.sendDailySavingsSummary();
    res.json({ ok: true, count: sent });
  } catch (err) {
    res.status(500).json({ error: 'Failed to send' });
  }
});

/** Unregister a player ID (e.g. on logout). */
router.post('/unregister', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { playerId } = registerSchema.parse(req.body);
    await pushService.unregisterPlayerId(req.userId!, playerId);
    res.json({ ok: true });
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: err.errors[0]?.message ?? 'Invalid input' });
      return;
    }
    res.status(500).json({ error: 'Failed to unregister push' });
  }
});

export default router;
