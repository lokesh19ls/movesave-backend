import request from 'supertest';

jest.mock('../lib/prisma', () => ({
  prisma: {
    moveAiInsight: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
    },
    moveAiUsage: { create: jest.fn() },
    moveAiGoal: {
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      findMany: jest.fn(),
    },
  },
}));

jest.mock('../lib/gemini', () => ({
  isGeminiConfigured: jest.fn(() => false),
  generateGeminiText: jest.fn(),
}));

import app from '../app';
import { prisma } from '../lib/prisma';
import { signToken } from '../lib/jwt';

const mocked = prisma as unknown as {
  moveAiInsight: { findUnique: jest.Mock; upsert: jest.Mock };
  moveAiUsage: { create: jest.Mock };
  moveAiGoal: {
    findFirst: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
    findMany: jest.Mock;
  };
};

const userId = 'user-moveai-1';
const otherUserId = 'user-moveai-2';
const token = signToken({ userId, email: 'moveai@test.com' });
const otherToken = signToken({ userId: otherUserId, email: 'other@test.com' });

const sampleContext = {
  period: '30_days',
  historyDays: 92,
  workouts: 18,
  activeDays: 16,
  steps: 218420,
  distanceKm: 82.4,
  calories: 7840,
  trends: {
    distancePercent: 21,
    stepsPercent: 12,
    workoutsPercent: 28,
    direction: 'improving',
  },
  patterns: {
    mostActiveWeekday: 6,
    preferredActivity: 'walking',
    preferredTime: '18:00-20:00',
  },
  consistency: { score: 82, direction: 'improving' },
  projection: {
    horizonDays: 30,
    basedOnDays: 28,
    confidence: 'moderate',
    distanceKm: { min: 92, max: 106 },
    workouts: { min: 18, max: 22 },
  },
};

describe('MoveAI API', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mocked.moveAiInsight.findUnique.mockResolvedValue(null);
    mocked.moveAiInsight.upsert.mockImplementation(async ({ create }: { create: unknown }) => create);
    mocked.moveAiUsage.create.mockResolvedValue({});
    mocked.moveAiGoal.findFirst.mockResolvedValue(null);
    mocked.moveAiGoal.findMany.mockResolvedValue([]);
  });

  it('rejects unauthenticated insight requests', async () => {
    const res = await request(app)
      .post('/moveai/insight')
      .send({ context: sampleContext, language: 'en' });
    expect(res.status).toBe(401);
  });

  it('POST /moveai/insight returns fallback text and caches', async () => {
    const res = await request(app)
      .post('/moveai/insight')
      .set('Authorization', `Bearer ${token}`)
      .send({ context: sampleContext, language: 'en' });

    expect(res.status).toBe(200);
    expect(res.body.cached).toBe(false);
    expect(typeof res.body.text).toBe('string');
    expect(res.body.text.length).toBeGreaterThan(10);
    expect(mocked.moveAiInsight.upsert).toHaveBeenCalled();
    expect(mocked.moveAiUsage.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ userId, endpoint: 'insight', cached: false }),
      })
    );
  });

  it('POST /moveai/insight returns cached text when present', async () => {
    mocked.moveAiInsight.findUnique.mockResolvedValue({
      text: 'Cached insight about Saturday.',
      contextHash: null,
    });

    const res = await request(app)
      .post('/moveai/insight')
      .set('Authorization', `Bearer ${token}`)
      .send({ context: sampleContext, language: 'en' });

    expect(res.status).toBe(200);
    expect(res.body.cached).toBe(true);
    expect(res.body.text).toBe('Cached insight about Saturday.');
    expect(mocked.moveAiInsight.upsert).not.toHaveBeenCalled();
  });

  it('POST /moveai/chat answers with analytics-aware fallback', async () => {
    const res = await request(app)
      .post('/moveai/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({
        message: 'How am I doing?',
        context: sampleContext,
        language: 'en',
      });

    expect(res.status).toBe(200);
    expect(res.body.text).toContain('18');
    expect(res.body.text).toContain('82.4');
  });

  it('POST /moveai/explain-projection narrates given ranges', async () => {
    const res = await request(app)
      .post('/moveai/explain-projection')
      .set('Authorization', `Bearer ${token}`)
      .send({ context: sampleContext, language: 'en' });

    expect(res.status).toBe(200);
    expect(res.body.text).toContain('92');
    expect(res.body.text).toContain('106');
  });

  it('POST /moveai/summary validates period', async () => {
    const bad = await request(app)
      .post('/moveai/summary')
      .set('Authorization', `Bearer ${token}`)
      .send({ period: 'yearly', context: sampleContext, language: 'en' });
    expect(bad.status).toBe(400);

    const ok = await request(app)
      .post('/moveai/summary')
      .set('Authorization', `Bearer ${token}`)
      .send({ period: 'weekly', context: sampleContext, language: 'en' });
    expect(ok.status).toBe(200);
    expect(ok.body.period).toBe('weekly');
    expect(typeof ok.body.text).toBe('string');
  });

  it('POST /moveai/goals/accept creates a goal for the authenticated user only', async () => {
    mocked.moveAiGoal.create.mockResolvedValue({
      id: 'goal_1',
      weekStart: '2026-07-20',
      weeklySteps: 49000,
      workouts: 4,
      weeklyKm: 20,
      status: 'active',
    });

    const res = await request(app)
      .post('/moveai/goals/accept')
      .set('Authorization', `Bearer ${token}`)
      .send({
        weekStart: '2026-07-20',
        weeklySteps: 49000,
        workouts: 4,
        weeklyKm: 20,
      });

    expect(res.status).toBe(201);
    expect(res.body.id).toBe('goal_1');
    expect(mocked.moveAiGoal.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ userId, weeklySteps: 49000 }),
      })
    );

    // Other user creates separately — never sees first user's id by accident
    mocked.moveAiGoal.create.mockResolvedValue({
      id: 'goal_2',
      weekStart: '2026-07-20',
      weeklySteps: 40000,
      workouts: 3,
      weeklyKm: 15,
      status: 'active',
    });
    const other = await request(app)
      .post('/moveai/goals/accept')
      .set('Authorization', `Bearer ${otherToken}`)
      .send({
        weekStart: '2026-07-20',
        weeklySteps: 40000,
        workouts: 3,
        weeklyKm: 15,
      });
    expect(other.body.id).toBe('goal_2');
    expect(mocked.moveAiGoal.create).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ userId: otherUserId }),
      })
    );
  });

  it('GET /moveai/goals lists only via auth user query', async () => {
    mocked.moveAiGoal.findMany.mockResolvedValue([
      {
        id: 'goal_1',
        weekStart: '2026-07-20',
        weeklySteps: 49000,
        workouts: 4,
        weeklyKm: 20,
        status: 'active',
        acceptedAt: new Date('2026-07-20T10:00:00.000Z'),
        completedAt: null,
      },
    ]);

    const res = await request(app)
      .get('/moveai/goals')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.goals).toHaveLength(1);
    expect(mocked.moveAiGoal.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId } })
    );
  });

  it('rejects oversized context', async () => {
    const huge: Record<string, number> = {};
    for (let i = 0; i < 100; i++) huge[`k${i}`] = i;
    const res = await request(app)
      .post('/moveai/insight')
      .set('Authorization', `Bearer ${token}`)
      .send({ context: huge, language: 'en' });
    expect(res.status).toBe(400);
  });
});
