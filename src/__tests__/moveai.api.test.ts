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
import { generateGeminiText, isGeminiConfigured } from '../lib/gemini';
import { prisma } from '../lib/prisma';
import { signToken } from '../lib/jwt';
import { acceptMoveStressSpeech } from '../services/movestress-narration.service';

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
    (isGeminiConfigured as jest.Mock).mockReturnValue(false);
    (generateGeminiText as jest.Mock).mockReset();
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

  const localScript =
    'Your provisional level is Low. A workout was recorded. This describes a wellness pattern. A comfortable walk is optional. That closes the review.';
  const moveStressContext = {
    instructions: [
      'You are MOVEBOT, the Movesave wellness companion.',
      'Never say Extreme unless level is extreme.',
      'Do not invent a figure like 35.',
    ],
    level: 'low',
    levelLabel: 'Low',
    dayComplete: true,
    measurements: [{ kind: 'steps', display: '4200 steps', measured: 4200 }],
    selected: [],
    packageName: 'com.instagram.android',
    events: [{ package: 'com.instagram.android', type: 'MOVE_TO_FOREGROUND' }],
  };
  const safeNarration =
    'Your provisional level is Low. The recorded steps are 4200. This is a wellness pattern, not a medical finding. A short walk is optional if it feels helpful. That is the review.';

  it('POST /moveai/movestress/narrate requires a bearer token', async () => {
    const res = await request(app)
      .post('/moveai/movestress/narrate')
      .send({ language: 'en', localScript, context: moveStressContext });
    expect(res.status).toBe(401);
  });

  it('POST /moveai/movestress/narrate returns the local script when Gemini is unavailable', async () => {
    const res = await request(app)
      .post('/moveai/movestress/narrate')
      .set('Authorization', `Bearer ${token}`)
      .send({ language: 'en', localScript, context: moveStressContext });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ text: localScript });
    expect(generateGeminiText).not.toHaveBeenCalled();
  });

  it('POST /moveai/movestress/narrate returns Gemini speech that stays inside the review', async () => {
    (isGeminiConfigured as jest.Mock).mockReturnValue(true);
    (generateGeminiText as jest.Mock).mockResolvedValue(safeNarration);

    const res = await request(app)
      .post('/moveai/movestress/narrate')
      .set('Authorization', `Bearer ${token}`)
      .send({ language: 'en', localScript, context: moveStressContext });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ text: safeNarration });
    const [systemPrompt, contents] = (generateGeminiText as jest.Mock).mock.calls[0];
    expect(systemPrompt).toContain('Never say Extreme unless level is extreme.');
    expect(systemPrompt).toContain('Reply with the spoken words only.');
    expect(JSON.stringify(contents)).not.toContain('instagram');
    expect(JSON.stringify(contents)).not.toContain('MOVE_TO_FOREGROUND');
  });

  it.each([
    'This looks Extreme today.',
    'You did not exercise.',
    "You didn't exercise.",
    'You are stressed.',
    'This is a stress score.',
    'You took 9999 steps.',
    'About 35 minutes.',
  ])('POST /moveai/movestress/narrate drops unsafe wording: %s', async (unsafe) => {
    (isGeminiConfigured as jest.Mock).mockReturnValue(true);
    (generateGeminiText as jest.Mock).mockResolvedValue(unsafe);

    const res = await request(app)
      .post('/moveai/movestress/narrate')
      .set('Authorization', `Bearer ${token}`)
      .send({ language: 'en', localScript, context: moveStressContext });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ text: localScript });
  });

  it('does not treat instruction text as an allowed number', () => {
    expect(
      acceptMoveStressSpeech('About 35 minutes.', moveStressContext, { narration: true })
    ).toBe(false);
    expect(
      acceptMoveStressSpeech(safeNarration, moveStressContext, { narration: true })
    ).toBe(true);
  });

  it('POST /moveai/movestress/chat requires a bearer token', async () => {
    const res = await request(app)
      .post('/moveai/movestress/chat')
      .send({ language: 'en', message: 'What changed?', context: moveStressContext });
    expect(res.status).toBe(401);
  });

  it('POST /moveai/movestress/chat stays quiet when Gemini is unavailable', async () => {
    const res = await request(app)
      .post('/moveai/movestress/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({
        language: 'en',
        message: 'What changed?',
        history: [{ role: 'assistant', text: localScript }],
        context: moveStressContext,
      });
    expect(res.status).toBe(503);
    expect(res.body.text).toBeUndefined();
  });

  it('POST /moveai/movestress/chat returns a short answer from the review', async () => {
    (isGeminiConfigured as jest.Mock).mockReturnValue(true);
    (generateGeminiText as jest.Mock).mockResolvedValue(
      'The review shows 4200 steps at a Low pattern. That is the only change in this review.'
    );

    const res = await request(app)
      .post('/moveai/movestress/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({
        language: 'en',
        message: 'What changed?',
        history: [
          { role: 'user', text: 'Tell me the review.' },
          { role: 'assistant', text: localScript },
        ],
        context: moveStressContext,
      });

    expect(res.status).toBe(200);
    expect(res.body.text).toContain('4200');
    const contents = (generateGeminiText as jest.Mock).mock.calls[0][1] as Array<{
      role: string;
      parts: { text: string }[];
    }>;
    expect(contents.map((turn) => turn.role)).toEqual(['user', 'model', 'user']);
    expect(contents[2].parts[0].text).toContain('What changed?');
    expect(JSON.stringify(contents)).not.toContain('instagram');
  });

  it('POST /moveai/movestress/chat drops a reply that leaves the review', async () => {
    (isGeminiConfigured as jest.Mock).mockReturnValue(true);
    (generateGeminiText as jest.Mock).mockResolvedValue('You are stressed and did not exercise.');

    const res = await request(app)
      .post('/moveai/movestress/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ language: 'en', message: 'Am I stressed?', context: moveStressContext });

    expect(res.status).toBe(503);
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
