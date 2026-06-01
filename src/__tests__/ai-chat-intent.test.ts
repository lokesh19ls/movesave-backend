import { detectChatIntent } from '../services/ai-chat-intent.service';
import { buildUniversalFallback } from '../services/ai-chat-fallback.service';
import { normalizeHistoryForGemini } from '../services/ai-chat-reply.service';
import type { AiCoachContext } from '../services/ai-context-engine.service';

const mockCtx = {
  userName: 'Lokesh',
  currencySymbol: '₹',
  weeklyDistanceKm: 3.4,
  weeklyWorkouts: 10,
  streakDays: 1,
  favoriteWorkout: 'walking',
  preferredWorkoutTime: 'Morning',
  recentWeatherSummary: 'Clear (28°C)',
  recoveryScore: 72,
  fatigueTrend: 'low' as const,
  weeklyCalories: 500,
  weeklyCo2SavedKg: 1.2,
  monthlyCo2SavedKg: 4,
  monthlyMoneySaved: 100,
  weeklyMoneySaved: 40,
  weeklySteps: 8000,
  goalProgress: 50,
  goal: null,
  activeChallenges: [],
  workoutTypeBreakdown: { walking: 5 },
  avgActiveDurationMin: 20,
  intenseWorkoutYesterday: false,
  paceImprovementPercent: null,
  avgPaceMinPerKm: null,
} as unknown as AiCoachContext;

describe('AI Chat Intent', () => {
  it('detects weather intent', () => {
    expect(detectChatIntent("what's weather now?").intent).toBe('weather');
    expect(detectChatIntent('How is the temperature for running?').intent).toBe('weather');
  });

  it('detects workout suggestion', () => {
    expect(detectChatIntent('suggest me some exercise').intent).toBe('workout_recommendation');
  });

  it('detects pattern analysis', () => {
    expect(detectChatIntent('analysis my pattern and give today plan').intent).toBe('pattern_analysis');
  });

  it('maps clarification after weather question to weather', () => {
    const history = [
      { role: 'user', message: "what's weather now?" },
      { role: 'assistant', message: 'Hi you logged 3km...' },
    ];
    expect(detectChatIntent('I asked weather', history).intent).toBe('weather');
  });

  it('universal fallback answers weather without intro', () => {
    const reply = buildUniversalFallback("what's weather now?", mockCtx);
    expect(reply.toLowerCase()).toContain('weather');
    expect(reply).toContain('Clear');
    expect(reply).not.toMatch(/Ask me about endurance/i);
  });

  it('universal fallback answers arbitrary questions with snapshot', () => {
    const reply = buildUniversalFallback('how many steps did I do?', mockCtx);
    expect(reply.toLowerCase()).toContain('steps');
    expect(reply).toMatch(/8[,.]?000/);
  });

  it('normalizes history to start with user role', () => {
    const contents = normalizeHistoryForGemini(
      [
        { role: 'assistant', message: 'Welcome message from coach' },
        { role: 'user', message: 'suggest exercise' },
        { role: 'assistant', message: 'Try walking' },
      ],
      'what is weather now?'
    );
    expect(contents[0].role).toBe('user');
    expect(contents[contents.length - 1].parts[0].text).toBe('what is weather now?');
  });
});
