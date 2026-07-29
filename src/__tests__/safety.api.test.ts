import request from 'supertest';

jest.mock('../lib/prisma', () => ({
  prisma: {
    user: { findUnique: jest.fn(), findMany: jest.fn() },
    emergencyContact: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    safetySession: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    safetyCheckIn: { create: jest.fn() },
    $transaction: jest.fn((arg: unknown) =>
      Array.isArray(arg) ? Promise.all(arg) : (arg as () => Promise<unknown>)()
    ),
  },
}));

jest.mock('../services/sms.service', () => ({
  sendSmsToMany: jest.fn().mockResolvedValue({ allOk: true, failures: [], results: [{ ok: true }] }),
}));

jest.mock('../services/push.service', () => ({
  sendPushToUser: jest.fn().mockResolvedValue(true),
}));

import app from '../app';
import { prisma } from '../lib/prisma';
import { signToken } from '../lib/jwt';

const mocked = prisma as unknown as {
  user: { findUnique: jest.Mock; findMany: jest.Mock };
  emergencyContact: {
    findMany: jest.Mock;
    findFirst: jest.Mock;
    count: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
    delete: jest.Mock;
  };
  safetySession: {
    findUnique: jest.Mock;
    findFirst: jest.Mock;
    findMany: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
  };
  safetyCheckIn: { create: jest.Mock };
  $transaction: jest.Mock;
};

const userId = 'user-safety-1';
const token = signToken({ userId, email: 'safety@test.com' });

describe('Safety API', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mocked.emergencyContact.findMany.mockResolvedValue([]);
    mocked.emergencyContact.count.mockResolvedValue(0);
    mocked.user.findUnique.mockResolvedValue({ displayName: 'Lokesh', name: 'Lokesh' });
    mocked.user.findMany.mockResolvedValue([]);
  });

  it('GET /safety/contacts returns contacts list', async () => {
    mocked.emergencyContact.findMany.mockResolvedValue([
      {
        id: 'ctc_1',
        name: 'Amma',
        relationship: 'mother',
        phoneNumber: '+919876543210',
        createdAt: new Date('2026-07-19T10:00:00.000Z'),
      },
    ]);

    const res = await request(app).get('/safety/contacts').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.contacts).toHaveLength(1);
    expect(res.body.contacts[0].relationship).toBe('mother');
  });

  it('POST /safety/contacts enforces max 5 contacts', async () => {
    mocked.emergencyContact.count.mockResolvedValue(5);

    const res = await request(app)
      .post('/safety/contacts')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Amma', relationship: 'mother', phoneNumber: '+919876543210' });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/Maximum 5/);
  });

  it('POST /safety/contacts creates contact', async () => {
    mocked.emergencyContact.create.mockResolvedValue({
      id: 'ctc_new',
      name: 'Amma',
      relationship: 'mother',
      phoneNumber: '+919876543210',
      createdAt: new Date('2026-07-19T10:00:00.000Z'),
    });

    const res = await request(app)
      .post('/safety/contacts')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Amma', relationship: 'mother', phoneNumber: '+919876543210' });

    expect(res.status).toBe(201);
    expect(res.body.id).toBe('ctc_new');
  });

  it('POST /safety/sessions creates session without liveSharingEnabled', async () => {
    mocked.safetySession.findUnique.mockResolvedValue(null);
    mocked.emergencyContact.count.mockResolvedValue(1);
    mocked.safetySession.create.mockResolvedValue({
      id: 'sess_2',
      workoutId: 'ws_2',
      liveSharingEnabled: false,
      checkinInterval: 30,
      startedAt: new Date('2026-07-19T10:00:00.000Z'),
      guardians: [{ contactId: 'ctc_1' }],
    });

    const res = await request(app)
      .post('/safety/sessions')
      .set('Authorization', `Bearer ${token}`)
      .send({
        workoutId: 'ws_2',
        workoutType: 'running',
        checkinInterval: 30,
        guardianIds: ['ctc_1'],
      });

    expect(res.status).toBe(201);
    expect(res.body.id).toBe('sess_2');
    expect(mocked.safetySession.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ liveSharingEnabled: false }),
      })
    );
  });

  it('POST /safety/sessions creates session', async () => {
    mocked.safetySession.findUnique.mockResolvedValue(null);
    mocked.emergencyContact.count.mockResolvedValue(1);
    mocked.safetySession.create.mockResolvedValue({
      id: 'sess_1',
      workoutId: 'ws_1',
      liveSharingEnabled: true,
      checkinInterval: 30,
      startedAt: new Date('2026-07-19T10:00:00.000Z'),
      guardians: [{ contactId: 'ctc_1' }],
    });
    mocked.emergencyContact.findMany.mockResolvedValue([
      { phoneNumber: '+919876543210' },
    ]);

    const res = await request(app)
      .post('/safety/sessions')
      .set('Authorization', `Bearer ${token}`)
      .send({
        workoutId: 'ws_1',
        workoutType: 'running',
        liveSharingEnabled: true,
        checkinInterval: 30,
        guardianIds: ['ctc_1'],
      });

    expect(res.status).toBe(201);
    expect(res.body.id).toBe('sess_1');
    expect(res.body.guardianIds).toEqual(['ctc_1']);
    expect(res.body).not.toHaveProperty('trackingUrl');
    expect(res.body).not.toHaveProperty('shareToken');
  });

  it('POST /safety/sessions/:id/check-ins records safe check-in', async () => {
    mocked.safetySession.findFirst.mockResolvedValue({
      id: 'sess_1',
      userId,
      status: 'active',
      guardians: [],
    });
    mocked.safetyCheckIn.create.mockResolvedValue({});
    mocked.safetySession.update.mockResolvedValue({});

    const res = await request(app)
      .post('/safety/sessions/sess_1/check-ins')
      .set('Authorization', `Bearer ${token}`)
      .send({ status: 'safe' });

    expect(res.status).toBe(204);
  });

  it('POST /safety/sessions/:id/sos returns WhatsApp guardian links', async () => {
    mocked.safetySession.findFirst.mockResolvedValue({
      id: 'sess_1',
      userId,
      workoutId: 'ws_1',
      sosTriggered: false,
      guardians: [
        {
          contact: {
            id: 'ctc_1',
            name: 'Amma',
            phoneNumber: '+919876543210',
            relationship: 'mother',
          },
        },
      ],
    });
    mocked.safetySession.update.mockResolvedValue({});

    const res = await request(app)
      .post('/safety/sessions/sess_1/sos')
      .set('Authorization', `Bearer ${token}`)
      .send({ latitude: 11.0168, longitude: 76.9558 });

    expect(res.status).toBe(200);
    expect(res.body.sosTriggered).toBe(true);
    expect(res.body.whatsappMessage).toContain('EMERGENCY ALERT');
    expect(res.body.locationUrl).toContain('maps.google.com');
    expect(res.body).not.toHaveProperty('trackingUrl');
    expect(res.body.guardians[0].whatsappUrl).toContain('wa.me/919876543210');
  });

  it('GET /safety/history returns timeline items', async () => {
    mocked.safetySession.findMany.mockResolvedValue([
      {
        id: 'sess_1',
        workoutType: 'running',
        startedAt: new Date('2026-07-19T10:00:00.000Z'),
        liveSharingEnabled: true,
        checkinsPassed: 2,
        sosTriggered: false,
        status: 'safe',
      },
    ]);

    const res = await request(app).get('/safety/history').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.items[0].status).toBe('safe');
    expect(res.body.items[0].checkInsPassed).toBe(2);
  });
});
