import request from 'supertest';

jest.mock('../lib/prisma', () => ({
  prisma: {
    user: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    activity: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      findMany: jest.fn(),
      aggregate: jest.fn(),
    },
    xpTransaction: {
      findUnique: jest.fn(),
      create: jest.fn(),
    },
    chestProgressEvent: {
      findUnique: jest.fn(),
      create: jest.fn(),
    },
    chest: {
      findFirst: jest.fn(),
      create: jest.fn(),
    },
    workoutPushSession: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
    },
    userMissionDay: {
      findMany: jest.fn(),
      upsert: jest.fn(),
    },
    $transaction: jest.fn((ops: unknown) =>
      Array.isArray(ops) ? Promise.all(ops) : (ops as () => Promise<unknown>)()
    ),
  },
}));

jest.mock('../services/push.service', () => ({
  notifyActivityComplete: jest.fn().mockResolvedValue({ delivered: false }),
  notifyActivityStart: jest.fn(),
  notifyActivityProgress: jest.fn(),
}));

jest.mock('../services/ai-coaching.service', () => ({
  schedulePostWorkoutAiInsight: jest.fn(),
}));

jest.mock('../services/community.service', () => ({
  checkAndNotifyChallengeCompletion: jest.fn().mockResolvedValue(undefined),
}));

import app from '../app';
import { prisma } from '../lib/prisma';
import { signToken } from '../lib/jwt';

const mocked = prisma as unknown as {
  user: { findFirst: jest.Mock; findUnique: jest.Mock; update: jest.Mock };
  activity: {
    findFirst: jest.Mock;
    findUnique: jest.Mock;
    create: jest.Mock;
    findMany: jest.Mock;
    aggregate: jest.Mock;
  };
  xpTransaction: { findUnique: jest.Mock; create: jest.Mock };
  chestProgressEvent: { findUnique: jest.Mock; create: jest.Mock };
  chest: { findFirst: jest.Mock; create: jest.Mock };
  userMissionDay: { findMany: jest.Mock; upsert: jest.Mock };
  $transaction: jest.Mock;
};

const userId = 'user-gym-1';
const token = signToken({ userId, email: 'gym@test.com' });

describe('MoveGym activity API', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mocked.user.findFirst.mockResolvedValue({ id: userId });
    mocked.activity.findFirst.mockResolvedValue(null);
    mocked.xpTransaction.findUnique.mockResolvedValue(null);
    mocked.chestProgressEvent.findUnique.mockResolvedValue(null);
    mocked.chest.findFirst.mockResolvedValue(null);
    mocked.activity.findMany.mockResolvedValue([]);
    mocked.activity.aggregate.mockResolvedValue({
      _count: { id: 1 },
      _sum: { distanceKm: 0, moneySaved: 0, steps: 0, calories: 420 },
    });
    mocked.userMissionDay.findMany.mockResolvedValue([]);
    mocked.user.findUnique.mockResolvedValue({
      id: userId,
      lifetimeXp: 1000,
      coins: 50,
      equippedReward: null,
      treeGrowthPercent: 5,
      unlockedRewards: [],
      chestProgress: 1,
    });
    mocked.user.update.mockResolvedValue({});
    mocked.$transaction.mockImplementation(async (ops: unknown) => {
      if (Array.isArray(ops)) return Promise.all(ops);
      return (ops as () => Promise<unknown>)();
    });
    mocked.xpTransaction.create.mockResolvedValue({});
    mocked.chestProgressEvent.create.mockResolvedValue({});
  });

  it('POST /activities/complete accepts type gym without routePath', async () => {
    const created = {
      id: 'sess-gym-1',
      userId,
      type: 'gym',
      distanceKm: 0,
      steps: 0,
      durationMin: 45,
      pausedDurationMin: 0,
      calories: 420,
      moneySaved: 0,
      co2Saved: 0,
      startLat: null,
      startLng: null,
      endLat: null,
      endLng: null,
      routePath: null,
      weatherTempC: null,
      weatherCode: null,
      weatherDescription: null,
      notes: null,
      rating: null,
      exerciseName: 'Gym Workout',
      muscleGroup: 'chest',
      caloriesSource: 'healthConnect',
      healthConnectId: 'hc-session-1',
      avgHeartRate: 128,
      maxHeartRate: 162,
      minHeartRate: 92,
      intensityScore: 72,
      durationSeconds: 2700,
      workoutSessionId: 'sess-gym-1',
      createdAt: new Date('2026-08-02T10:00:00.000Z'),
    };
    mocked.activity.create.mockResolvedValue(created);

    const res = await request(app)
      .post('/activities/complete')
      .set('Authorization', `Bearer ${token}`)
      .send({
        workoutSessionId: 'sess-gym-1',
        type: 'gym',
        distanceKm: 0,
        steps: 0,
        durationMin: 45,
        durationSeconds: 2700,
        calories: 420,
        moneySaved: 0,
        co2Saved: 0,
        exerciseName: 'Gym Workout',
        muscleGroup: 'chest',
        caloriesSource: 'healthConnect',
        healthConnectId: 'hc-session-1',
        avgHeartRate: 128,
        maxHeartRate: 162,
        minHeartRate: 92,
        intensityScore: 72,
      });

    expect(res.status).toBe(201);
    expect(res.body.activity.type).toBe('gym');
    expect(res.body.activity.muscleGroup).toBe('chest');
    expect(res.body.activity.distanceKm).toBe(0);
    expect(res.body.activity.hasRoute).toBe(false);
    expect(mocked.activity.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          id: 'sess-gym-1',
          type: 'gym',
          distanceKm: 0,
          muscleGroup: 'chest',
          healthConnectId: 'hc-session-1',
        }),
      })
    );
  });

  it('dedupes Health Connect imports by healthConnectId', async () => {
    mocked.activity.findFirst
      .mockResolvedValueOnce(null) // session lookup
      .mockResolvedValueOnce({
        id: 'existing-gym',
        userId,
        type: 'gym',
        distanceKm: 0,
        steps: 0,
        durationMin: 40,
        pausedDurationMin: 0,
        calories: 380,
        moneySaved: 0,
        co2Saved: 0,
        startLat: null,
        startLng: null,
        endLat: null,
        endLng: null,
        routePath: null,
        weatherTempC: null,
        weatherCode: null,
        weatherDescription: null,
        notes: null,
        rating: null,
        exerciseName: 'Gym Workout',
        muscleGroup: 'back',
        caloriesSource: 'healthConnect',
        healthConnectId: 'hc-dup',
        avgHeartRate: 120,
        maxHeartRate: 150,
        minHeartRate: 90,
        intensityScore: 60,
        durationSeconds: 2400,
        workoutSessionId: 'old-sess',
        createdAt: new Date(),
      });

    const res = await request(app)
      .post('/activities/complete')
      .set('Authorization', `Bearer ${token}`)
      .send({
        workoutSessionId: 'new-sess',
        type: 'gym',
        distanceKm: 0,
        durationMin: 40,
        calories: 380,
        healthConnectId: 'hc-dup',
        muscleGroup: 'back',
      });

    expect(res.status).toBe(201);
    expect(res.body.activity.id).toBe('existing-gym');
    expect(mocked.activity.create).not.toHaveBeenCalled();
  });
});
