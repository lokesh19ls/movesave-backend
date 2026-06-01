import { Router } from 'express';
import {
  createActivity,
  createCustomWorkout,
  getActivitiesByUser,
  getActivityById,
  getWorkoutTypes,
} from '../services/activity.service';
import { checkAndNotifyChallengeCompletion } from '../services/community.service';
import {
  trackActivitySchema,
  activityStartSchema,
  activityProgressSchema,
  customWorkoutSchema,
} from '../schemas/activity.schema';
import * as pushService from '../services/push.service';
import { schedulePostWorkoutAiInsight } from '../services/ai-coaching.service';
import { ZodError } from 'zod';
import { optionalAuth, requireAuth, type AuthRequest } from '../middleware/auth.middleware';

const router = Router();

// GET /activities/types - Choose activity (list of workout options)
router.get('/types', optionalAuth, async (req: AuthRequest, res) => {
  const types = await getWorkoutTypes(req.userId);
  res.json(types);
});

// POST /activities/types/custom - Add a custom workout type for current user
router.post('/types/custom', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = customWorkoutSchema.parse(req.body);
    const created = await createCustomWorkout(parsed, req.userId!);
    res.status(201).json({
      id: created.id,
      workoutId: `custom:${created.id}`,
      name: created.name,
      description: created.description,
      type: created.type,
      isCustom: true,
    });
  } catch (error) {
    if (error instanceof ZodError) {
      res.status(400).json({
        error: 'Validation failed',
        details: error.errors.map((e) => ({ path: e.path.join('.'), message: e.message })),
      });
      return;
    }
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') {
      res.status(409).json({ error: 'Custom workout name already exists' });
      return;
    }
    res.status(500).json({ error: 'Failed to create custom workout' });
  }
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
    const pushResult = await pushService.notifyActivityComplete(
      activity.userId,
      {
        moneySaved: activity.moneySaved,
        distanceKm: activity.distanceKm,
        type: activity.type,
      },
      parsed.workoutSessionId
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
    res.status(201).json({
      ...activity,
      pushNotification: pushResult,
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
    const pushResult = await pushService.notifyActivityComplete(
      activity.userId,
      {
        moneySaved: activity.moneySaved,
        distanceKm: activity.distanceKm,
        type: activity.type,
      },
      parsed.workoutSessionId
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
    res.status(201).json({
      ...activity,
      pushNotification: pushResult,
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
