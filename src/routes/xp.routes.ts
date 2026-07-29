import { Router } from 'express';
import { ZodError } from 'zod';
import { requireAuth, type AuthRequest } from '../middleware/auth.middleware';
import { getApiBaseUrl } from '../lib/avatar-url';
import { awardXpSchema, leaderboardQuerySchema } from '../schemas/xp.schema';
import * as xpService from '../services/xp.service';
import { prisma } from '../lib/prisma';

const router = Router();

function handleError(res: import('express').Response, error: unknown, fallback: string) {
  if (error instanceof ZodError) {
    res.status(400).json({
      error: 'Validation failed',
      details: error.errors.map((e) => ({ path: e.path.join('.'), message: e.message })),
    });
    return;
  }
  if (error instanceof Error) {
    if (error.message === 'User not found' || error.message === 'Mission not found' || error.message === 'Reward not found') {
      res.status(404).json({ error: error.message });
      return;
    }
    if (
      error.message === 'Mission not completed' ||
      error.message === 'Mission already claimed' ||
      error.message === 'Reward not unlocked' ||
      error.message === 'Activity not found'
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
    await xpService.awardDailyLoginXp(req.userId!);
    const progress = await xpService.getXpProgress(req.userId!);
    res.json(progress);
  } catch (error) {
    handleError(res, error, 'Failed to load XP profile');
  }
});

router.post('/award', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = awardXpSchema.parse(req.body);
    const activity = await prisma.activity.findFirst({
      where: { id: parsed.activityId, userId: req.userId! },
    });
    if (!activity) {
      res.status(400).json({ error: 'Activity not found' });
      return;
    }
    const award = await xpService.awardWorkoutXp(req.userId!, activity);
    if (!award) {
      const progress = await xpService.getXpProgress(req.userId!);
      res.json({ alreadyAwarded: true, progress });
      return;
    }
    res.json(award);
  } catch (error) {
    handleError(res, error, 'Failed to award XP');
  }
});

router.get('/missions/today', requireAuth, async (req: AuthRequest, res) => {
  try {
    const data = await xpService.getTodayMissions(req.userId!);
    res.json(data);
  } catch (error) {
    handleError(res, error, 'Failed to load missions');
  }
});

router.post('/missions/:id/claim', requireAuth, async (req: AuthRequest, res) => {
  try {
    const progress = await xpService.claimMission(req.userId!, req.params.id);
    res.json({ progress });
  } catch (error) {
    handleError(res, error, 'Failed to claim mission');
  }
});

router.get('/roadmap', requireAuth, async (req: AuthRequest, res) => {
  try {
    const data = await xpService.getRoadmap(req.userId!);
    res.json(data);
  } catch (error) {
    handleError(res, error, 'Failed to load roadmap');
  }
});

router.get('/sources', (_req, res) => {
  res.json(xpService.getXpSources());
});

router.get('/leaderboard', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { period } = leaderboardQuerySchema.parse(req.query);
    const data = await xpService.getXpLeaderboard(period, req.userId!, getApiBaseUrl(req));
    res.json(data);
  } catch (error) {
    handleError(res, error, 'Failed to load leaderboard');
  }
});

router.get('/streak', requireAuth, async (req: AuthRequest, res) => {
  try {
    const data = await xpService.getXpStreak(req.userId!);
    res.json(data);
  } catch (error) {
    handleError(res, error, 'Failed to load streak');
  }
});

router.post('/rewards/:id/equip', requireAuth, async (req: AuthRequest, res) => {
  try {
    const result = await xpService.equipReward(req.userId!, req.params.id);
    res.json(result);
  } catch (error) {
    handleError(res, error, 'Failed to equip reward');
  }
});

export default router;
