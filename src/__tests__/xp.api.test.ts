import request from 'supertest';

jest.mock('../lib/prisma', () => ({
  prisma: {
    user: {
      findUnique: jest.fn(),
      update: jest.fn(),
      findMany: jest.fn(),
    },
    activity: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      aggregate: jest.fn(),
    },
    xpTransaction: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      groupBy: jest.fn(),
    },
    userMissionDay: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      upsert: jest.fn(),
      update: jest.fn(),
    },
    $transaction: jest.fn((ops: unknown[]) => Promise.all(ops)),
  },
}));

import app from '../app';
import { prisma } from '../lib/prisma';
import { signToken } from '../lib/jwt';

const mocked = prisma as unknown as {
  user: { findUnique: jest.Mock; update: jest.Mock; findMany: jest.Mock };
  activity: { findFirst: jest.Mock; findMany: jest.Mock; aggregate: jest.Mock };
  xpTransaction: {
    findUnique: jest.Mock;
    findFirst: jest.Mock;
    create: jest.Mock;
    groupBy: jest.Mock;
  };
  userMissionDay: {
    findMany: jest.Mock;
    findUnique: jest.Mock;
    upsert: jest.Mock;
    update: jest.Mock;
  };
  $transaction: jest.Mock;
};

const userId = 'user-xp-1';
const token = signToken({ userId, email: 'xp@test.com' });

const baseUser = {
  id: userId,
  lifetimeXp: 38250,
  coins: 2540,
  equippedReward: null,
  treeGrowthPercent: 5,
  unlockedRewards: ['profile_border', 'running_shoes'],
  lastDailyLoginXpDate: '2026-07-16',
};

describe('XP API', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mocked.activity.findMany.mockResolvedValue([{ createdAt: new Date() }]);
    mocked.activity.aggregate.mockResolvedValue({
      _count: { id: 218 },
      _sum: { distanceKm: 845, moneySaved: 18540, steps: 0, calories: 0 },
    });
    mocked.userMissionDay.findMany.mockResolvedValue([]);
    mocked.xpTransaction.groupBy.mockResolvedValue([]);
    mocked.user.update.mockResolvedValue(baseUser);
  });

  it('GET /xp/me returns progression state', async () => {
    mocked.user.findUnique.mockResolvedValue(baseUser);
    mocked.xpTransaction.findFirst.mockResolvedValue({ id: 'daily' });

    const res = await request(app).get('/xp/me').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.lifetimeXp).toBe(38250);
    expect(res.body.level).toBeGreaterThan(1);
    expect(res.body.title).toBeTruthy();
    expect(res.body).toHaveProperty('xpIntoLevel');
    expect(res.body).toHaveProperty('workoutCount');
  });

  it('GET /xp/missions/today returns mission list', async () => {
    const res = await request(app)
      .get('/xp/missions/today')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.missions).toHaveLength(4);
    expect(res.body.completeAllReward).toEqual({ xp: 500, chest: 'epic' });
  });

  it('GET /xp/sources returns static catalog', async () => {
    const res = await request(app).get('/xp/sources');
    expect(res.status).toBe(200);
    expect(res.body.sources.length).toBeGreaterThan(0);
  });

  it('GET /xp/roadmap returns milestones', async () => {
    mocked.user.findUnique.mockResolvedValue({ lifetimeXp: 1200 });
    const res = await request(app)
      .get('/xp/roadmap')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.milestones[0].unlocked).toBe(true);
  });

  it('GET /xp/leaderboard returns entries', async () => {
    mocked.xpTransaction.groupBy.mockResolvedValue([
      { userId, _sum: { xpAmount: 500 } },
    ]);
    mocked.user.findMany.mockResolvedValue([
      {
        id: userId,
        userId: 'runner1',
        name: 'Rohan',
        displayName: 'Rohan',
        lifetimeXp: 5000,
        avatarUpdatedAt: null,
        avatarData: null,
      },
    ]);

    const res = await request(app)
      .get('/xp/leaderboard?period=weekly')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.entries[0].rank).toBe(1);
    expect(res.body.entries[0].isCurrentUser).toBe(true);
  });

  it('GET /xp/streak returns timeline', async () => {
    const res = await request(app)
      .get('/xp/streak')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.timeline).toHaveLength(4);
  });
});
