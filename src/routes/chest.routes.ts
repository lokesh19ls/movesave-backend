import { Router } from 'express';
import { ZodError, z } from 'zod';
import { requireAuth, type AuthRequest } from '../middleware/auth.middleware';
import * as chestService from '../services/chest.service';
import { prisma } from '../lib/prisma';

const router = Router();

const progressWorkoutSchema = z.object({
  activityId: z.string().min(1),
});

function handleError(res: import('express').Response, error: unknown, fallback: string) {
  if (error instanceof ZodError) {
    res.status(400).json({
      error: 'Validation failed',
      details: error.errors.map((e) => ({ path: e.path.join('.'), message: e.message })),
    });
    return;
  }
  if (error instanceof Error) {
    if (error.message === 'User not found' || error.message === 'Chest not found') {
      res.status(404).json({ error: error.message });
      return;
    }
    if (
      error.message === 'Reward not owned' ||
      error.message === 'Reward is not equipable' ||
      error.message === 'Chest already opened'
    ) {
      res.status(400).json({ error: error.message });
      return;
    }
    res.status(500).json({ error: error.message });
    return;
  }
  res.status(500).json({ error: fallback });
}

router.get('/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const data = await chestService.getChestStatus(req.userId!);
    res.json(data);
  } catch (error) {
    handleError(res, error, 'Failed to load chest status');
  }
});

router.post('/progress/workout', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { activityId } = progressWorkoutSchema.parse(req.body);
    const activity = await prisma.activity.findFirst({
      where: { id: activityId, userId: req.userId! },
    });
    if (!activity) {
      res.status(400).json({ error: 'Activity not found' });
      return;
    }
    const chest = await chestService.awardWorkoutChestProgress(req.userId!, activityId);
    res.json(chest);
  } catch (error) {
    handleError(res, error, 'Failed to award chest progress');
  }
});

router.post('/:chestId/open', requireAuth, async (req: AuthRequest, res) => {
  try {
    const data = await chestService.openChest(req.userId!, req.params.chestId);
    res.json(data);
  } catch (error) {
    handleError(res, error, 'Failed to open chest');
  }
});

router.get('/inventory', requireAuth, async (req: AuthRequest, res) => {
  try {
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const data = await chestService.getInventory(req.userId!, category);
    res.json(data);
  } catch (error) {
    handleError(res, error, 'Failed to load inventory');
  }
});

router.post('/rewards/:rewardId/equip', requireAuth, async (req: AuthRequest, res) => {
  try {
    const data = await chestService.equipChestReward(req.userId!, req.params.rewardId);
    res.json(data);
  } catch (error) {
    handleError(res, error, 'Failed to equip reward');
  }
});

router.get('/history', requireAuth, async (req: AuthRequest, res) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
    const data = await chestService.getChestHistory(req.userId!, page, limit);
    res.json(data);
  } catch (error) {
    handleError(res, error, 'Failed to load chest history');
  }
});

router.get('/types', (_req, res) => {
  res.json(chestService.getChestTypes());
});

router.get('/rules', (_req, res) => {
  res.json(chestService.getChestRules());
});

export default router;
