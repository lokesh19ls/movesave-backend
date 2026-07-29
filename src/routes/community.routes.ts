import { Router } from 'express';
import {
  getLeaderboard,
  getChallenges,
  getFeed,
  joinChallenge,
  leaveChallenge,
  type LeaderboardFilter,
  type LeaderboardPeriod,
} from '../services/community.service';
import { optionalAuth, requireAuth, type AuthRequest } from '../middleware/auth.middleware';
import { getApiBaseUrl } from '../lib/avatar-url';

const router = Router();

router.get('/leaderboards', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const filter = (req.query.filter as LeaderboardFilter) ?? 'distance';
    const period = (req.query.period as LeaderboardPeriod) ?? 'week';
    const limit = Math.min(parseInt(req.query.limit as string) || 50, 100);

    if (!['distance', 'moneySaved'].includes(filter)) {
      res.status(400).json({ error: 'Invalid filter. Use: distance, moneySaved' });
      return;
    }
    if (!['week', 'month'].includes(period)) {
      res.status(400).json({ error: 'Invalid period. Use: week, month' });
      return;
    }

    const leaderboard = await getLeaderboard(
      filter,
      period,
      limit,
      req.userId,
      getApiBaseUrl(req)
    );
    res.json(leaderboard);
  } catch (error) {
    console.error('Leaderboard error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/challenges', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const challenges = await getChallenges(req.userId);
    res.json(challenges);
  } catch (error) {
    console.error('Challenges error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/challenges/:id/join', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { id } = req.params;
    const participant = await joinChallenge(req.userId!, id);
    res.status(201).json(participant);
  } catch (error: unknown) {
    const prismaError = error as { code?: string };
    if (prismaError?.code === 'P2002') {
      res.status(409).json({ error: 'Already joined this challenge' });
      return;
    }
    console.error('Join challenge error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/challenges/:id/leave', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { id } = req.params;
    await leaveChallenge(req.userId!, id);
    res.status(200).json({ message: 'Left challenge' });
  } catch (error) {
    console.error('Leave challenge error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/feed', async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit as string) || 30, 100);
    const feed = await getFeed(limit, getApiBaseUrl(req));
    res.json(feed);
  } catch (error) {
    console.error('Feed error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
