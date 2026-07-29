import {
  FallbackMoveAiProvider,
  hashContext,
  sanitizeMoveAiContext,
} from '../services/moveai-provider';

describe('MoveAI context privacy', () => {
  it('strips PII and raw session payloads', () => {
    const sanitized = sanitizeMoveAiContext({
      workouts: 18,
      distanceKm: 82.4,
      email: 'secret@example.com',
      phone: '+919999999999',
      latitude: 11.0,
      longitude: 76.0,
      routePath: [{ lat: 1, lng: 2 }],
      emergencyContacts: [{ name: 'Amma' }],
      activities: [{ id: 'a1' }],
      trends: { distancePercent: 21, direction: 'improving' },
      patterns: { preferredActivity: 'walking' },
    });

    expect(sanitized.workouts).toBe(18);
    expect(sanitized.distanceKm).toBe(82.4);
    expect(sanitized.email).toBeUndefined();
    expect(sanitized.phone).toBeUndefined();
    expect(sanitized.latitude).toBeUndefined();
    expect(sanitized.longitude).toBeUndefined();
    expect(sanitized.routePath).toBeUndefined();
    expect(sanitized.emergencyContacts).toBeUndefined();
    expect(sanitized.activities).toBeUndefined();
    expect((sanitized.trends as { distancePercent: number }).distancePercent).toBe(21);
  });

  it('hashContext is stable for same payload', () => {
    const a = hashContext({ workouts: 1, steps: 2 });
    const b = hashContext({ workouts: 1, steps: 2 });
    const c = hashContext({ workouts: 1, steps: 3 });
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });
});

describe('MoveAI fallback provider', () => {
  const provider = new FallbackMoveAiProvider();

  it('insight mentions trend when present', async () => {
    const result = await provider.generateInsight(
      'en',
      JSON.stringify({
        workouts: 10,
        trends: { direction: 'improving', distancePercent: 18 },
      })
    );
    expect(result.provider).toBe('fallback');
    expect(result.text).toContain('improving');
    expect(result.text).toContain('18');
  });

  it('projection narrates ranges without inventing numbers', async () => {
    const result = await provider.explainProjection(
      'en',
      JSON.stringify({
        historyDays: 90,
        projection: {
          confidence: 'moderate',
          basedOnDays: 28,
          distanceKm: { min: 92, max: 106 },
          workouts: { min: 18, max: 22 },
        },
      })
    );
    expect(result.text).toContain('92');
    expect(result.text).toContain('106');
    expect(result.text).toContain('18–22');
    expect(result.text.toLowerCase()).not.toMatch(/lose|kg|body fat|diabetes/);
  });

  it('chat medical questions get a boundary response', async () => {
    const result = await provider.answerQuestion(
      'en',
      'Will I lose 8 kg and prevent diabetes?',
      JSON.stringify({ workouts: 5 })
    );
    expect(result.text.toLowerCase()).toContain('cannot diagnose');
  });
});
