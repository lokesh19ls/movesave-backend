import { Router } from 'express';
import { createActivity, getActivitiesByUser } from '../services/activity.service';
import {
  trackActivitySchema,
  activityProgressSchema,
} from '../schemas/activity.schema';
import { ACTIVITY_OPTIONS } from '../constants/activity-types';
import * as pushService from '../services/push.service';
import { ZodError } from 'zod';
import { optionalAuth, requireAuth, type AuthRequest } from '../middleware/auth.middleware';

const router = Router();

// GET /activities/types - Choose activity (list of workout options)
router.get('/types', (_req, res) => {
  res.json(ACTIVITY_OPTIONS);
});

// POST /activities/start - Called when user starts exercise; sends motivational push
router.post('/start', requireAuth, async (req: AuthRequest, res) => {
  try {
    await pushService.notifyActivityStart(req.userId!);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to send notification' });
  }
});

// POST /activities/progress - Called when user backgrounds app during exercise
router.post('/progress', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { distanceKm, durationMin, type } = activityProgressSchema.parse(req.body);
    await pushService.notifyActivityProgress(req.userId!, {
      distanceKm,
      durationMin,
      type,
    });
    res.json({ ok: true });
  } catch (err) {
    if (err instanceof ZodError) {
      res.status(400).json({
        error: 'Validation failed',
        details: err.errors.map((e) => ({ path: e.path.join('.'), message: e.message })),
      });
      return;
    }
    res.status(500).json({ error: 'Failed to send notification' });
  }
});

router.post('/track', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = trackActivitySchema.parse(req.body);
    const userId = req.userId ?? parsed.userId;
    if (!userId) {
      res.status(400).json({ error: 'userId required (in body or via Authorization)' });
      return;
    }
    const activity = await createActivity(parsed, userId);
    pushService
      .notifyActivityComplete(activity.userId, {
        moneySaved: activity.moneySaved,
        distanceKm: activity.distanceKm,
        type: activity.type,
      })
      .catch(() => {});
    res.status(201).json(activity);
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
    console.error('Activity track error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /activities/complete - Post completed activity (alias for /track)
router.post('/complete', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = trackActivitySchema.parse(req.body);
    const userId = req.userId ?? parsed.userId;
    if (!userId) {
      res.status(400).json({ error: 'userId required (in body or via Authorization)' });
      return;
    }
    const activity = await createActivity(parsed, userId);
    pushService
      .notifyActivityComplete(activity.userId, {
        moneySaved: activity.moneySaved,
        distanceKm: activity.distanceKm,
        type: activity.type,
      })
      .catch(() => {});
    res.status(201).json(activity);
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
    console.error('Activity complete error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/:userId', async (req, res) => {
  try {
    const { userId } = req.params;
    const limit = Math.min(parseInt(req.query.limit as string) || 50, 100);
    const activities = await getActivitiesByUser(userId, limit);
    res.json(activities);
  } catch (error) {
    console.error('List activities error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
