import request from 'supertest';

jest.mock('../lib/prisma', () => {
  const workoutPushSession = {
    findUnique: jest.fn().mockResolvedValue(null),
    create: jest.fn().mockResolvedValue({}),
    update: jest.fn().mockResolvedValue({}),
  };
  return {
    prisma: {
      $transaction: jest.fn((fn: (tx: { workoutPushSession: typeof workoutPushSession }) => Promise<unknown>) =>
        fn({ workoutPushSession })
      ),
      user: {
        findUnique: jest.fn(),
        create: jest.fn(),
        findFirst: jest.fn(),
      },
      activity: {
        create: jest.fn(),
        findMany: jest.fn(),
      },
      challenge: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
      },
      challengeParticipant: {
        create: jest.fn(),
        deleteMany: jest.fn(),
      },
      notification: {
        create: jest.fn().mockResolvedValue({}),
      },
    },
  };
});

import app from '../app';
import { prisma } from '../lib/prisma';
import { signToken } from '../lib/jwt';

type MockedPrisma = {
  $transaction: jest.Mock;
  user: { findUnique: jest.Mock; create: jest.Mock; findFirst: jest.Mock };
  activity: { create: jest.Mock; findMany: jest.Mock };
  challenge: { findMany: jest.Mock; findFirst: jest.Mock };
  challengeParticipant: { create: jest.Mock; deleteMany: jest.Mock };
  notification: { create: jest.Mock };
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

  describe('Activities', () => {
    const mockResolveUser = (id: string) => {
      mockedPrisma.user.findFirst.mockImplementation((args: { where?: { OR?: Array<{ id?: string; userId?: string }> } }) => {
        const or = args?.where?.OR ?? [];
        const lookupId = or[0]?.id ?? or[0]?.userId;
        return Promise.resolve(lookupId ? { id: lookupId } : null);
      });
    };

    it('GET /activities/types - returns workout options', async () => {
      const res = await request(app).get('/activities/types');
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.length).toBeGreaterThan(0);
      expect(res.body[0]).toHaveProperty('workoutId');
      expect(res.body[0]).toHaveProperty('type');
      expect(res.body[0]).toHaveProperty('name');
      expect(res.body[0]).toHaveProperty('description');
    });

    const mockActivity = {
      id: 'act-1',
      userId: 'user-1',
      type: 'walking',
      distanceKm: 2.5,
      steps: 3200,
      durationMin: 25,
      calories: 125,
      moneySaved: 0.38,
      co2Saved: 300,
      startLat: null,
      startLng: null,
      endLat: null,
      endLng: null,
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
      expect(res.body).toMatchObject({
        type: 'walking',
        distanceKm: 2.5,
        steps: 3200,
        durationMin: 25,
      });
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
      expect(res.body).toMatchObject({
        type: 'walking',
        distanceKm: 2.5,
        steps: 3200,
        durationMin: 25,
      });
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
      expect(res.body.userId).toBe('user-from-token');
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
