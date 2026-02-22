import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthRequest } from '../middleware/auth.middleware';
import * as pushService from '../services/push.service';

const router = Router();

const registerSchema = z.object({
  playerId: z.string().min(1, 'playerId is required'),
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
