import request from 'supertest';

jest.mock('../lib/prisma', () => {
  const workoutPushSession = {
    findUnique: jest.fn().mockResolvedValue(null),
    create: jest.fn().mockResolvedValue({}),
    update: jest.fn().mockResolvedValue({}),
  };
  return {
    prisma: {
      $transaction: jest.fn((arg: unknown) => {
        if (typeof arg === 'function') {
          return (arg as (tx: { workoutPushSession: typeof workoutPushSession }) => Promise<unknown>)(
            { workoutPushSession }
          );
        }
        return Promise.all(arg as Promise<unknown>[]);
      }),
      user: {
        findUnique: jest.fn(),
        create: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
      },
      activity: {
        create: jest.fn(),
        findMany: jest.fn(),
        findFirst: jest.fn(),
        aggregate: jest.fn().mockResolvedValue({
          _count: { id: 0 },
          _sum: { distanceKm: 0, moneySaved: 0, steps: 0, calories: 0 },
        }),
      },
      challenge: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
      },
      challengeParticipant: {
        create: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        deleteMany: jest.fn(),
      },
      notification: {
        create: jest.fn().mockResolvedValue({}),
      },
      aiInsight: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn(),
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      chatSession: {
        create: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn(),
        update: jest.fn(),
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      chatMessage: {
        create: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
      },
      admin: {
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
        update: jest.fn(),
      },
      feedback: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn(),
        delete: jest.fn(),
      },
      xpTransaction: {
        findUnique: jest.fn().mockResolvedValue(null),
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({}),
        groupBy: jest.fn().mockResolvedValue([]),
      },
      userMissionDay: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn(),
        upsert: jest.fn().mockResolvedValue({}),
        update: jest.fn(),
      },
      chest: {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockResolvedValue({
          id: 'chest-1',
          rarity: 'common',
          source: 'workout',
          earnedAt: new Date(),
        }),
        update: jest.fn(),
      },
      chestProgressEvent: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({}),
      },
      userInventoryItem: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
    },
  };
});

import app from '../app';
import { prisma } from '../lib/prisma';
import { signToken } from '../lib/jwt';
import { signAdminToken } from '../lib/admin-jwt';

type MockedPrisma = {
  $transaction: jest.Mock;
  user: { findUnique: jest.Mock; create: jest.Mock; findFirst: jest.Mock; update: jest.Mock };
  activity: { create: jest.Mock; findMany: jest.Mock; findFirst: jest.Mock };
  challenge: { findMany: jest.Mock; findFirst: jest.Mock };
  challengeParticipant: { create: jest.Mock; findMany: jest.Mock; deleteMany: jest.Mock };
  notification: { create: jest.Mock };
  aiInsight: { findFirst: jest.Mock; create: jest.Mock; deleteMany: jest.Mock };
  chatSession: {
    create: jest.Mock;
    findMany: jest.Mock;
    findFirst: jest.Mock;
    update: jest.Mock;
    deleteMany: jest.Mock;
  };
  chatMessage: { create: jest.Mock; findMany: jest.Mock };
  admin: { findUnique: jest.Mock; findMany: jest.Mock; create: jest.Mock; update: jest.Mock };
  feedback: { count: jest.Mock; findMany: jest.Mock; update: jest.Mock; delete: jest.Mock };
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
};
const mockedPrisma = prisma as unknown as MockedPrisma;

describe('API Endpoints', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('GET /health', () => {
    it('returns 200 with status ok', async () => {
      const res = await request(app).get('/health');
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ status: 'ok' });
    });
  });

  describe('Auth', () => {
    const mockUser = {
      id: 'user-1',
      userId: 'johndoe',
      email: 'test@example.com',
      phone: '+919900000099',
      name: 'Test',
      displayName: 'Test',
      hasBike: null,
      hasCar: null,
      avatarUpdatedAt: null,
      avatarData: null,
      passwordHash: 'hashed',
      heightCm: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    it('POST /auth/register - creates user and returns token', async () => {
      mockedPrisma.user.findUnique.mockResolvedValue(null);
      mockedPrisma.user.create.mockResolvedValue(mockUser);

      const res = await request(app)
        .post('/auth/register')
        .send({
          email: 'test@example.com',
          phone: '+919900000099',
          password: 'secret123',
          name: 'Test',
          userId: 'johndoe',
        });

      expect(res.status).toBe(201);
      expect(res.body).toHaveProperty('token');
      expect(res.body.user).toMatchObject({
        id: 'user-1',
        userId: 'johndoe',
        email: 'test@example.com',
        name: 'Test',
        displayName: 'Test',
        avatarUrl: null,
      });
    });

    it('POST /auth/register - 409 when userId taken', async () => {
      mockedPrisma.user.findUnique.mockImplementation((args: { where: { userId?: string; email?: string } }) =>
        args.where.userId ? Promise.resolve(mockUser) : Promise.resolve(null)
      );

      const res = await request(app)
        .post('/auth/register')
        .send({
          email: 'other@example.com',
          phone: '+919900000098',
          password: 'secret123',
          name: 'Other',
          userId: 'johndoe',
        });

      expect(res.status).toBe(409);
      expect(res.body.error).toBe('userId is not available');
    });

    it('POST /auth/register - 409 when email exists', async () => {
      mockedPrisma.user.findUnique.mockImplementation((args: { where: { userId?: string; email?: string } }) =>
        args.where.userId ? Promise.resolve(null) : Promise.resolve(mockUser)
      );

      const res = await request(app)
        .post('/auth/register')
        .send({
          email: 'test@example.com',
          phone: '+919900000097',
          password: 'secret123',
          name: 'Test',
          userId: 'newuser',
        });

      expect(res.status).toBe(409);
      expect(res.body.error).toContain('already registered');
    });

    it('POST /auth/register - 400 on validation error', async () => {
      const res = await request(app)
        .post('/auth/register')
        .send({ email: 'invalid', password: 'short', name: '', userId: 'ab' });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Validation failed');
    });

    it('POST /auth/login - returns token', async () => {
      const bcrypt = require('bcrypt');
      jest.spyOn(bcrypt, 'compare').mockResolvedValue(true);
      mockedPrisma.user.findUnique.mockResolvedValue(mockUser);

      const res = await request(app)
        .post('/auth/login')
        .send({ email: 'test@example.com', password: 'secret123' });

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('token');
      expect(res.body.user.email).toBe('test@example.com');
    });

    it('POST /auth/login - 401 on wrong password', async () => {
      const bcrypt = require('bcrypt');
      jest.spyOn(bcrypt, 'compare').mockResolvedValue(false);
      mockedPrisma.user.findUnique.mockResolvedValue(mockUser);

      const res = await request(app)
        .post('/auth/login')
        .send({ email: 'test@example.com', password: 'wrong' });

      expect(res.status).toBe(401);
    });

    it('POST /auth/logout - returns 200', async () => {
      const res = await request(app).post('/auth/logout');
      expect(res.status).toBe(200);
      expect(res.body.message).toBe('Logged out');
    });
  });

  describe('Auth OTP (MSG91 client-side)', () => {
    const originalFetch = global.fetch;
    const originalAuthKey = process.env.MSG91_AUTH_KEY;

    beforeEach(() => {
      process.env.MSG91_AUTH_KEY = 'test-authkey';
    });

    afterEach(() => {
      global.fetch = originalFetch;
      if (originalAuthKey === undefined) delete process.env.MSG91_AUTH_KEY;
      else process.env.MSG91_AUTH_KEY = originalAuthKey;
    });

    it('POST /auth/otp/send - directs client to Flutter SDK', async () => {
      const res = await request(app)
        .post('/auth/otp/send')
        .send({ phone: '9876543210' });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('OTP_CLIENT_SIDE');
    });

    it('POST /auth/otp/verify - verifies accessToken', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          type: 'success',
          message: 'verified',
          identifier: '919876543210',
        }),
      }) as unknown as typeof fetch;

      const res = await request(app)
        .post('/auth/otp/verify')
        .send({ accessToken: 'jwt-from-flutter' });

      expect(res.status).toBe(200);
      expect(res.body.verified).toBe(true);
    });
  });

  describe('Admin API', () => {
    const adminUser = {
      id: 'admin-1',
      email: 'admin@moveandsave.app',
      passwordHash: 'hashed',
      name: 'Super Admin',
      role: 'superadmin',
      isActive: true,
    };

    it('POST /admin/auth/login - returns accessToken', async () => {
      const bcrypt = require('bcrypt');
      jest.spyOn(bcrypt, 'compare').mockResolvedValue(true);
      mockedPrisma.admin.findUnique.mockResolvedValue(adminUser);

      const res = await request(app)
        .post('/admin/auth/login')
        .send({ email: 'admin@moveandsave.app', password: 'admin123' });

      expect(res.status).toBe(200);
      expect(res.body.accessToken).toBeDefined();
      expect(res.body.user.role).toBe('superadmin');
    });

    it('GET /admin/dashboard - 401 without token', async () => {
      const res = await request(app).get('/admin/dashboard');
      expect(res.status).toBe(401);
    });

    it('GET /admin/system-info - returns version with admin token', async () => {
      const token = signAdminToken({
        adminId: 'admin-1',
        email: 'admin@moveandsave.app',
        role: 'superadmin',
      });

      const res = await request(app)
        .get('/admin/system-info')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.systemInfo).toHaveProperty('apiVersion');
      expect(res.body.systemInfo).toHaveProperty('uptime');
    });
  });

  describe('Activities', () => {
    const mockResolveUser = (id: string) => {
      mockedPrisma.user.findFirst.mockImplementation((args: { where?: { OR?: Array<{ id?: string; userId?: string }> } }) => {
        const or = args?.where?.OR ?? [];
        const lookupId = or[0]?.id ?? or[0]?.userId;
        return Promise.resolve(lookupId ? { id: lookupId } : null);
      });
      mockedPrisma.user.findUnique.mockResolvedValue({
        id,
        chestProgress: 0,
        lifetimeXp: 0,
        coins: 0,
        unlockedRewards: [],
        treeGrowthPercent: 0,
        equippedReward: null,
        passwordHash: 'hashed',
      });
    };

    it('GET /activities/types - returns walking, running, jogging, cycling, and gym', async () => {
      const res = await request(app).get('/activities/types');
      expect(res.status).toBe(200);
      expect(res.body).toEqual([
        expect.objectContaining({ workoutId: 'walking', type: 'walking', name: 'Walking' }),
        expect.objectContaining({ workoutId: 'running', type: 'running', name: 'Running' }),
        expect.objectContaining({ workoutId: 'jogging', type: 'jogging', name: 'Jogging' }),
        expect.objectContaining({ workoutId: 'cycling', type: 'cycling', name: 'Cycling' }),
        expect.objectContaining({
          workoutId: 'gymWorkout',
          type: 'gym',
          name: 'Gym Workout',
          showMap: false,
        }),
      ]);
      expect(res.body).toHaveLength(5);
    });

    const mockActivity = {
      id: 'act-1',
      userId: 'user-1',
      type: 'walking',
      distanceKm: 2.5,
      steps: 3200,
      durationMin: 25,
      pausedDurationMin: 0,
      calories: 125,
      moneySaved: 0.38,
      co2Saved: 300,
      startLat: 12.9,
      startLng: 78.1,
      endLat: 12.91,
      endLng: 78.11,
      routePath: [
        { lat: 12.9, lng: 78.1 },
        { lat: 12.905, lng: 78.105 },
        { lat: 12.91, lng: 78.11 },
      ],
      weatherTempC: null,
      weatherCode: null,
      weatherDescription: null,
      notes: null,
      rating: null,
      createdAt: new Date(),
    };

    it('POST /activities/track - saves with userId in body', async () => {
      mockResolveUser('user-1');
      mockedPrisma.activity.create.mockResolvedValue(mockActivity);

      const res = await request(app)
        .post('/activities/track')
        .send({
          userId: 'user-1',
          workoutSessionId: 'test-workout-session-1',
          type: 'walking',
          distanceKm: 2.5,
          steps: 3200,
          durationMin: 25,
          calories: 125,
          moneySaved: 0.38,
          co2Saved: 300,
        });

      expect(res.status).toBe(201);
      expect(res.body.activity).toMatchObject({
        type: 'walking',
        distanceKm: 2.5,
        steps: 3200,
        durationMin: 25,
      });
      expect(res.body.chest).toBeTruthy();
    });

    it('POST /activities/track - 400 when userId missing', async () => {
      const res = await request(app)
        .post('/activities/track')
        .send({
          workoutSessionId: 'test-workout-session-1',
          type: 'walking',
          distanceKm: 2.5,
          steps: 0,
          durationMin: 25,
          calories: 125,
          moneySaved: 0.38,
          co2Saved: 300,
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('userId');
    });

    it('POST /activities/track - 400 on validation error', async () => {
      const res = await request(app)
        .post('/activities/track')
        .send({
          userId: 'user-1',
          workoutSessionId: 'test-workout-session-1',
          type: 'invalid',
          distanceKm: -1,
          durationMin: 25,
          calories: 125,
          moneySaved: 0.38,
          co2Saved: 300,
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Validation failed');
    });

    it('POST /activities/complete - saves completed activity', async () => {
      mockResolveUser('user-1');
      mockedPrisma.activity.create.mockResolvedValue(mockActivity);

      const res = await request(app)
        .post('/activities/complete')
        .send({
          userId: 'user-1',
          workoutSessionId: 'test-workout-session-1',
          type: 'walking',
          distanceKm: 2.5,
          steps: 3200,
          durationMin: 25,
          calories: 125,
          moneySaved: 0.38,
          co2Saved: 300,
          notes: 'Great walk!',
          rating: 5,
        });

      expect(res.status).toBe(201);
      expect(res.body.activity).toMatchObject({
        type: 'walking',
        distanceKm: 2.5,
        steps: 3200,
        durationMin: 25,
      });
      expect(res.body.chest).toBeTruthy();
    });

    it('POST /activities/track - uses userId from Bearer token', async () => {
      mockResolveUser('user-from-token');
      const token = signToken({ userId: 'user-from-token', email: 'a@b.com' });
      mockedPrisma.activity.create.mockResolvedValue({
        ...mockActivity,
        userId: 'user-from-token',
      });

      const res = await request(app)
        .post('/activities/track')
        .set('Authorization', `Bearer ${token}`)
        .send({
          workoutSessionId: 'test-workout-session-1',
          type: 'running',
          distanceKm: 5,
          steps: 5000,
          durationMin: 30,
          calories: 400,
          moneySaved: 0.75,
          co2Saved: 600,
        });

      expect(res.status).toBe(201);
      expect(res.body.activity.userId).toBe('user-from-token');
      expect(mockedPrisma.activity.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            userId: 'user-from-token',
            type: 'running',
          }),
        })
      );
    });

    it('GET /activities/:userId - returns list', async () => {
      mockResolveUser('user-1');
      mockedPrisma.activity.findMany.mockResolvedValue([mockActivity]);

      const res = await request(app).get('/activities/user-1');

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body).toHaveLength(1);
      expect(res.body[0].type).toBe('walking');
      expect(res.body[0].hasRoute).toBe(true);
      expect(res.body[0].routePointCount).toBe(3);
      expect(res.body[0].routePath).toBeUndefined();
    });

    it('POST /activities/complete - saves routePath for map replay', async () => {
      mockResolveUser('user-1');

      const routePath = [
        { lat: 9.88, lng: 78.11 },
        { lat: 9.881, lng: 78.112 },
        { lat: 9.882, lng: 78.113 },
      ];

      mockedPrisma.activity.create.mockResolvedValue({
        ...mockActivity,
        routePath,
        startLat: 9.88,
        startLng: 78.11,
        endLat: 9.882,
        endLng: 78.113,
      });

      const res = await request(app)
        .post('/activities/complete')
        .send({
          userId: 'user-1',
          workoutSessionId: 'test-workout-session-1',
          type: 'walking',
          distanceKm: 1.2,
          steps: 1500,
          durationMin: 15,
          calories: 80,
          moneySaved: 0.2,
          co2Saved: 100,
          routePath,
        });

      expect(res.status).toBe(201);
      expect(res.body.activity.routePath).toEqual(routePath);
      expect(res.body.activity.hasRoute).toBe(true);
      expect(mockedPrisma.activity.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            routePath,
            startLat: 9.88,
            endLat: 9.882,
          }),
        })
      );
    });

    it('GET /activities/detail/:id - returns full route', async () => {
      const token = signToken({ userId: 'user-1', email: 'a@b.com' });
      mockResolveUser('user-1');
      mockedPrisma.activity.findFirst.mockResolvedValue(mockActivity);

      const res = await request(app)
        .get('/activities/detail/act-1')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.id).toBe('act-1');
      expect(res.body.routePath).toHaveLength(3);
      expect(res.body.routePath[0]).toEqual({ lat: 12.9, lng: 78.1 });
    });
  });

  describe('AI Coach', () => {
    const sampleActivities = [
      {
        type: 'walking',
        distanceKm: 3,
        steps: 4000,
        durationMin: 30,
        calories: 150,
        moneySaved: 40,
        co2Saved: 500,
        createdAt: new Date(),
        weatherDescription: 'Clear',
        weatherTempC: 28,
      },
      {
        type: 'cycling',
        distanceKm: 8,
        steps: 0,
        durationMin: 25,
        calories: 220,
        moneySaved: 80,
        co2Saved: 900,
        createdAt: new Date(Date.now() - 86400000),
        weatherDescription: null,
        weatherTempC: null,
      },
    ];

    it('GET /ai/coach/dashboard - 401 without auth', async () => {
      const res = await request(app).get('/ai/coach/dashboard');
      expect(res.status).toBe(401);
    });

    const mockResolveUser = (id: string) => {
      mockedPrisma.user.findFirst.mockImplementation((args: { where?: { OR?: Array<{ id?: string; userId?: string }> } }) => {
        const or = args?.where?.OR ?? [];
        const lookupId = or[0]?.id ?? or[0]?.userId;
        return Promise.resolve(lookupId ? { id: lookupId } : null);
      });
      mockedPrisma.user.findUnique.mockResolvedValue({ name: 'Test', displayName: 'Runner' });
    };

    it('GET /ai/coach/dashboard - returns coach sections', async () => {
      const token = signToken({ userId: 'user-1', email: 'a@b.com' });
      mockResolveUser('user-1');
      mockedPrisma.activity.findMany.mockResolvedValue(sampleActivities);
      mockedPrisma.challengeParticipant.findMany.mockResolvedValue([]);
      mockedPrisma.aiInsight.findFirst.mockResolvedValue(null);
      mockedPrisma.aiInsight.create.mockImplementation(({ data }) =>
        Promise.resolve({
          id: 'ai-1',
          generatedAt: new Date(),
          expiresAt: new Date(Date.now() + 3600000),
          ...data,
        })
      );

      const res = await request(app)
        .get('/ai/coach/dashboard')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.sections).toBeDefined();
      expect(res.body.sections.dailyInsights.length).toBeGreaterThan(0);
      expect(res.body.analytics.weeklyDistanceKm).toBeGreaterThan(0);
      expect(typeof res.body.geminiEnabled).toBe('boolean');
    });
  });

  describe('AI Coach Chat', () => {
    const mockResolveUser = (id: string) => {
      mockedPrisma.user.findFirst.mockImplementation((args: { where?: { OR?: Array<{ id?: string; userId?: string }> } }) => {
        const or = args?.where?.OR ?? [];
        const lookupId = or[0]?.id ?? or[0]?.userId;
        return Promise.resolve(lookupId ? { id: lookupId } : null);
      });
      mockedPrisma.user.findUnique.mockResolvedValue({ name: 'Test', displayName: 'Runner' });
    };

    const sampleActivities = [
      {
        type: 'cycling',
        distanceKm: 8,
        steps: 0,
        durationMin: 25,
        calories: 220,
        moneySaved: 80,
        co2Saved: 900,
        createdAt: new Date(),
        weatherDescription: 'Clear',
        weatherTempC: 28,
      },
    ];

    it('POST /ai/chat/sessions - creates session with welcome message', async () => {
      const token = signToken({ userId: 'user-1', email: 'a@b.com' });
      mockResolveUser('user-1');
      mockedPrisma.activity.findMany.mockResolvedValue(sampleActivities);
      mockedPrisma.challengeParticipant.findMany.mockResolvedValue([]);

      const session = {
        id: 'sess-1',
        userId: 'user-1',
        personality: 'supportive',
        goal: null,
        title: 'MoveSave AI Coach',
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      mockedPrisma.chatSession.create.mockResolvedValue(session);
      mockedPrisma.chatMessage.create.mockImplementation(({ data }) =>
        Promise.resolve({
          id: 'msg-1',
          createdAt: new Date(),
          metadata: data.metadata ?? null,
          ...data,
        })
      );

      const res = await request(app)
        .post('/ai/chat/sessions')
        .set('Authorization', `Bearer ${token}`)
        .send({ personality: 'supportive', goal: 'Weight Loss' });

      expect(res.status).toBe(201);
      expect(res.body.session.id).toBe('sess-1');
      expect(res.body.welcomeMessage.role).toBe('assistant');
      expect(Array.isArray(res.body.messages)).toBe(true);
      expect(res.body.messages[0].sessionId).toBe('sess-1');
    });

    it('GET /ai/chat/suggestions - returns chips', async () => {
      const token = signToken({ userId: 'user-1', email: 'a@b.com' });
      mockResolveUser('user-1');
      mockedPrisma.activity.findMany.mockResolvedValue(sampleActivities);
      mockedPrisma.challengeParticipant.findMany.mockResolvedValue([]);

      const res = await request(app)
        .get('/ai/chat/suggestions')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.suggestions)).toBe(true);
      expect(res.body.suggestions.length).toBeGreaterThan(0);
    });

    it('POST /ai/chat/sessions/:id/messages - 400 on unsafe content', async () => {
      const token = signToken({ userId: 'user-1', email: 'a@b.com' });
      mockResolveUser('user-1');

      const res = await request(app)
        .post('/ai/chat/sessions/sess-1/messages')
        .set('Authorization', `Bearer ${token}`)
        .send({ message: 'Give me a diagnosis for chest pain' });

      expect(res.status).toBe(400);
    });
  });

  describe('Profile avatar', () => {
    const jpegHeader = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

    it('PUT /users/me/avatar - 401 without auth', async () => {
      const res = await request(app)
        .put('/users/me/avatar')
        .attach('avatar', jpegHeader, { filename: 'a.jpg', contentType: 'image/jpeg' });
      expect(res.status).toBe(401);
    });

    it('PUT /users/me/avatar - uploads and returns avatarUrl', async () => {
      const token = signToken({ userId: 'user-1', email: 'a@b.com' });
      const now = new Date();
      mockedPrisma.user.findFirst.mockResolvedValue({ id: 'user-1' });
      mockedPrisma.user.update.mockResolvedValue({
        userId: 'johndoe',
        avatarUpdatedAt: now,
      });

      const res = await request(app)
        .put('/users/me/avatar')
        .set('Authorization', `Bearer ${token}`)
        .attach('avatar', jpegHeader, { filename: 'a.jpg', contentType: 'image/jpeg' });

      expect(res.status).toBe(200);
      expect(res.body.avatarUrl).toContain('/users/johndoe/avatar?v=');
    });

    it('GET /users/:userId/avatar - 404 when no avatar', async () => {
      mockedPrisma.user.findFirst.mockResolvedValue(null);
      const res = await request(app).get('/users/johndoe/avatar');
      expect(res.status).toBe(404);
    });

    it('GET /users/:userId/avatar - serves image bytes', async () => {
      const now = new Date();
      mockedPrisma.user.findFirst.mockResolvedValue({
        avatarData: jpegHeader,
        avatarMime: 'image/jpeg',
        avatarUpdatedAt: now,
      });

      const res = await request(app).get('/users/johndoe/avatar');
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('image/jpeg');
      expect(res.body.length).toBeGreaterThan(0);
    });

    it('DELETE /users/me/avatar - clears avatar', async () => {
      const token = signToken({ userId: 'user-1', email: 'a@b.com' });
      mockedPrisma.user.findFirst.mockResolvedValue({ id: 'user-1' });
      mockedPrisma.user.update.mockResolvedValue({});

      const res = await request(app)
        .delete('/users/me/avatar')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
    });
  });

  describe('Community', () => {
    it('GET /community/leaderboards - returns list', async () => {
      mockedPrisma.activity.findMany.mockResolvedValue([]);

      const res = await request(app)
        .get('/community/leaderboards')
        .query({ filter: 'distance', period: 'week' });

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
    });

    it('GET /community/leaderboards - 400 on invalid filter', async () => {
      const res = await request(app)
        .get('/community/leaderboards')
        .query({ filter: 'invalid' });

      expect(res.status).toBe(400);
    });

    it('GET /community/challenges - returns list', async () => {
      mockedPrisma.challenge.findMany.mockResolvedValue([
        {
          id: 'c1',
          title: 'Run 50 km',
          description: null,
          targetValue: 50,
          unit: 'km',
          type: 'distance',
          periodStart: new Date(),
          periodEnd: new Date(),
          createdAt: new Date(),
          participants: [],
        },
      ]);

      const res = await request(app).get('/community/challenges');

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body[0]).toMatchObject({ title: 'Run 50 km', targetValue: 50 });
    });

    it('GET /community/feed - returns list', async () => {
      mockedPrisma.activity.findMany.mockResolvedValue([]);

      const res = await request(app).get('/community/feed');

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
    });

    it('POST /community/challenges/:id/join - 401 without auth', async () => {
      const res = await request(app)
        .post('/community/challenges/challenge-1/join');

      expect(res.status).toBe(401);
    });

    it('POST /community/challenges/:id/leave - 401 without auth', async () => {
      const res = await request(app)
        .post('/community/challenges/challenge-1/leave');

      expect(res.status).toBe(401);
    });

    it('POST /community/challenges/:id/join - 201 with valid auth', async () => {
      const token = signToken({ userId: 'user-1', email: 'test@example.com' });
      mockedPrisma.challengeParticipant.create.mockResolvedValue({
        id: 'p1',
        userId: 'user-1',
        challengeId: 'ch-1',
        joinedAt: new Date(),
      });

      const res = await request(app)
        .post('/community/challenges/ch-1/join')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(201);
    });
  });
});
