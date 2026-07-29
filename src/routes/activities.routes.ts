import { Router } from 'express';
import {
  createActivity,
  getActivitiesByUser,
  getActivityById,
  getWorkoutTypes,
} from '../services/activity.service';
import { checkAndNotifyChallengeCompletion } from '../services/community.service';
import {
  trackActivitySchema,
  activityStartSchema,
  activityProgressSchema,
} from '../schemas/activity.schema';
import * as pushService from '../services/push.service';
import { schedulePostWorkoutAiInsight } from '../services/ai-coaching.service';
import { awardWorkoutXp } from '../services/xp.service';
import { awardWorkoutChestProgress } from '../services/chest.service';
import { ZodError } from 'zod';
import { optionalAuth, requireAuth, type AuthRequest } from '../middleware/auth.middleware';

const router = Router();

async function completeActivityWithSideEffects(
  userId: string,
  activity: Awaited<ReturnType<typeof createActivity>>,
  workoutSessionId: string
) {
  const pushResult = await pushService.notifyActivityComplete(
    activity.userId,
    {
      moneySaved: activity.moneySaved,
      distanceKm: activity.distanceKm,
      type: activity.type,
    },
    workoutSessionId
  );
  checkAndNotifyChallengeCompletion(
    activity.userId,
    {
      distanceKm: activity.distanceKm,
      moneySaved: activity.moneySaved,
      steps: activity.steps,
    },
    activity.id
  ).catch(() => {});
  schedulePostWorkoutAiInsight(userId, activity.id);
  let xp = null;
  try {
    xp = await awardWorkoutXp(userId, activity);
  } catch (err) {
    console.error('XP award error:', err);
  }
  let chest = null;
  try {
    chest = await awardWorkoutChestProgress(userId, activity.id);
  } catch (err) {
    console.error('Chest progress error:', err);
  }
  return { pushResult, xp, chest };
}

// GET /activities/types - Choose activity (walking, running, jogging, cycling only)
router.get('/types', optionalAuth, async (_req: AuthRequest, res) => {
  res.json(await getWorkoutTypes());
});

// POST /activities/start - Called when user starts exercise; sends motivational push
router.post('/start', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { sessionId } = activityStartSchema.parse(req.body);
    const { delivered, skipped } = await pushService.notifyActivityStart(req.userId!, sessionId);
    res.json({
      ok: true,
      delivered,
      ...(skipped !== undefined && { skipped }),
      hint: delivered
        ? undefined
        : skipped
          ? 'Duplicate workout start push skipped for this session.'
          : 'Push not delivered. Check ONESIGNAL_APP_ID/ONESIGNAL_REST_API_KEY env and ensure /push/register was called with a valid subscriptionId for this user.',
    });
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

// POST /activities/progress - Called when user backgrounds app during exercise
router.post('/progress', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { sessionId, distanceKm, durationMin, type } = activityProgressSchema.parse(req.body);
    const { delivered, skipped } = await pushService.notifyActivityProgress(req.userId!, sessionId, {
      distanceKm,
      durationMin,
      type,
    });
    res.json({
      ok: true,
      delivered,
      ...(skipped !== undefined && { skipped }),
      hint: delivered
        ? undefined
        : skipped
          ? 'Duplicate workout progress push skipped for this session.'
          : 'Push not delivered. Check ONESIGNAL_APP_ID/ONESIGNAL_REST_API_KEY env and ensure /push/register was called with a valid subscriptionId for this user.',
    });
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
    const { pushResult, xp, chest } = await completeActivityWithSideEffects(
      userId,
      activity,
      parsed.workoutSessionId
    );
    res.status(201).json({
      activity: { ...activity, pushNotification: pushResult },
      xp,
      chest,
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
    const { pushResult, xp, chest } = await completeActivityWithSideEffects(
      userId,
      activity,
      parsed.workoutSessionId
    );
    res.status(201).json({
      activity: { ...activity, pushNotification: pushResult },
      xp,
      chest,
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
    console.error('Activity complete error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /activities/detail/:id - Full activity including routePath for history map
router.get('/detail/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const activity = await getActivityById(req.params.id, req.userId!);
    if (!activity) {
      res.status(404).json({ error: 'Activity not found' });
      return;
    }
    res.json(activity);
  } catch (error) {
    console.error('Activity detail error:', error);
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
