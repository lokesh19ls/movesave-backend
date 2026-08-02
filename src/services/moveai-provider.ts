import { createHash } from 'crypto';
import { generateGeminiText, isGeminiConfigured } from '../lib/gemini';
import {
  buildChatSystemPrompt,
  buildInsightSystemPrompt,
  buildProjectionSystemPrompt,
  buildSummarySystemPrompt,
} from './moveai-prompts';

/** Keys that must never be forwarded to an LLM. */
const BLOCKED_CONTEXT_KEYS = new Set([
  'email',
  'phone',
  'phoneNumber',
  'password',
  'passwordHash',
  'token',
  'accessToken',
  'refreshToken',
  'authorization',
  'gps',
  'latitude',
  'longitude',
  'routePath',
  'route',
  'location',
  'emergencyContact',
  'emergencyContacts',
  'guardians',
  'deviceId',
  'playerId',
  'pushPlayerIds',
  'avatar',
  'avatarData',
  'sessions',
  'activities',
  'rawWorkouts',
  'workoutsRaw',
]);

export type MoveAiTextResult = {
  text: string;
  provider: 'gemini' | 'fallback';
  model?: string;
};

export interface MoveAiProvider {
  generateInsight(language: string, contextJson: string): Promise<MoveAiTextResult>;
  answerQuestion(language: string, message: string, contextJson: string): Promise<MoveAiTextResult>;
  explainProjection(language: string, contextJson: string): Promise<MoveAiTextResult>;
  generateWeeklySummary(language: string, contextJson: string): Promise<MoveAiTextResult>;
  generateMonthlySummary(language: string, contextJson: string): Promise<MoveAiTextResult>;
}

/** Strip PII / raw workout payloads; keep only aggregate analytics. */
export function sanitizeMoveAiContext(raw: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (BLOCKED_CONTEXT_KEYS.has(key)) continue;
    if (key.toLowerCase().includes('email') || key.toLowerCase().includes('phone')) continue;
    if (Array.isArray(value) && value.length > 20) continue;
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      out[key] = sanitizeMoveAiContext(value as Record<string, unknown>);
      continue;
    }
    out[key] = value;
  }
  return out;
}

export function hashContext(context: Record<string, unknown>): string {
  return createHash('sha256').update(JSON.stringify(context)).digest('hex').slice(0, 24);
}

function fallbackInsight(context: Record<string, unknown>, language: string): string {
  const trends = context.trends as Record<string, unknown> | undefined;
  const direction = typeof trends?.direction === 'string' ? trends.direction : null;
  const distancePct =
    typeof trends?.distancePercent === 'number' ? Math.round(trends.distancePercent) : null;
  const patterns = context.patterns as Record<string, unknown> | undefined;
  const strongest = patterns?.mostActiveWeekday;

  if (language === 'ta') {
    if (distancePct != null && direction) {
      return `உங்கள் செயல்பாடு கடந்த காலத்துடன் ஒப்பிடும்போது ${distancePct}% (${direction}). MoveAI உங்கள் MoveSave வரலாற்றை அடிப்படையாகக் கொண்டு பகுப்பாய்வு செய்கிறது.`;
    }
    return 'MoveAI உங்கள் சமீபத்திய MoveSave செயல்பாட்டை ஆய்வு செய்கிறது. மேலும் பயிற்சிகள் தனிப்பயன் நுண்ணறிவுகளைத் திறக்கும்.';
  }

  if (distancePct != null && direction) {
    const dayHint =
      strongest != null ? ` Your patterns also highlight weekday ${strongest} as a strong day.` : '';
    return `Your activity is ${direction} — distance changed about ${distancePct}% vs the previous period.${dayHint}`;
  }
  if (typeof context.workouts === 'number' && context.workouts > 0) {
    return `You've logged ${context.workouts} workouts in this period. Keep moving — MoveAI will sharpen insights as more history arrives.`;
  }
  return "We're still learning your movement patterns. Complete a few workouts to unlock personalized MoveAI insights.";
}

function fallbackProjection(context: Record<string, unknown>): string {
  const projection = context.projection as Record<string, unknown> | undefined;
  const distance = projection?.distanceKm as { min?: number; max?: number } | undefined;
  const workouts = projection?.workouts as { min?: number; max?: number } | undefined;
  const confidence = typeof projection?.confidence === 'string' ? projection.confidence : 'limited';
  const basedOn =
    typeof projection?.basedOnDays === 'number'
      ? projection.basedOnDays
      : typeof context.historyDays === 'number'
        ? context.historyDays
        : null;

  const parts: string[] = [
    'Projection based on your recent MoveSave activity.',
  ];
  if (distance?.min != null && distance?.max != null) {
    parts.push(`If your current pattern continues, roughly ${distance.min}–${distance.max} km.`);
  }
  if (workouts?.min != null && workouts?.max != null) {
    parts.push(`About ${workouts.min}–${workouts.max} workouts.`);
  }
  if (basedOn != null) parts.push(`Based on ${basedOn} days of activity (${confidence} confidence).`);
  return parts.join(' ');
}

function fallbackSummary(period: 'weekly' | 'monthly', context: Record<string, unknown>): string {
  const workouts = context.workouts ?? '—';
  const distance = context.distanceKm ?? '—';
  const steps = context.steps ?? '—';
  const consistency = (context.consistency as { score?: number } | undefined)?.score;
  return [
    `Your ${period === 'weekly' ? 'week' : 'month'} with MoveAI`,
    `Workouts: ${workouts}. Distance: ${distance} km. Steps: ${steps}.`,
    consistency != null ? `Consistency: ${consistency}/100.` : '',
    'Projection and goals stay grounded in your MoveSave history — not invented estimates.',
  ]
    .filter(Boolean)
    .join(' ');
}

function fallbackChat(message: string, context: Record<string, unknown>): string {
  const lower = message.toLowerCase();
  if (
    /diagnos|injur|disease|diabetes|heart|blood pressure|lose \d+|kg|body fat|muscular|transform/.test(
      lower
    )
  ) {
    return 'MoveAI can analyze your MoveSave activity and habits, but it cannot diagnose medical conditions or predict body transformation. Ask about your workouts, trends, or goals instead.';
  }

  const workouts = context.workouts;
  const distance = context.distanceKm;
  const trends = context.trends as { direction?: string; distancePercent?: number } | undefined;
  const lines = [
    'Here is what your MoveSave analytics show right now:',
    workouts != null ? `• Workouts: ${workouts}` : null,
    distance != null ? `• Distance: ${distance} km` : null,
    trends?.direction
      ? `• Trend: ${trends.direction}${
          trends.distancePercent != null ? ` (${Math.round(trends.distancePercent)}% distance)` : ''
        }`
      : null,
    'Ask again when AI is available for a richer explanation — or try a more specific activity question.',
  ];
  return lines.filter(Boolean).join('\n');
}

async function callGemini(
  systemPrompt: string,
  userPrompt: string
): Promise<MoveAiTextResult> {
  if (!isGeminiConfigured()) {
    throw new Error('GEMINI_API_KEY is not configured');
  }
  const text = await generateGeminiText(systemPrompt, [
    { role: 'user', parts: [{ text: userPrompt }] },
  ]);
  return {
    text: text.trim(),
    provider: 'gemini',
    model: process.env.GEMINI_MODEL ?? 'gemini-2.5-flash-lite',
  };
}

export class GeminiMoveAiProvider implements MoveAiProvider {
  async generateInsight(language: string, contextJson: string): Promise<MoveAiTextResult> {
    return callGemini(
      buildInsightSystemPrompt(language),
      `Analytics JSON:\n${contextJson}\n\nWrite the daily insight.`
    );
  }

  async answerQuestion(
    language: string,
    message: string,
    contextJson: string
  ): Promise<MoveAiTextResult> {
    return callGemini(
      buildChatSystemPrompt(language),
      `Analytics JSON:\n${contextJson}\n\nUser question:\n${message}`
    );
  }

  async explainProjection(language: string, contextJson: string): Promise<MoveAiTextResult> {
    return callGemini(
      buildProjectionSystemPrompt(language),
      `Analytics JSON (includes projection ranges):\n${contextJson}\n\nNarrate the projection.`
    );
  }

  async generateWeeklySummary(language: string, contextJson: string): Promise<MoveAiTextResult> {
    return callGemini(
      buildSummarySystemPrompt('weekly', language),
      `Analytics JSON:\n${contextJson}\n\nWrite the weekly report.`
    );
  }

  async generateMonthlySummary(language: string, contextJson: string): Promise<MoveAiTextResult> {
    return callGemini(
      buildSummarySystemPrompt('monthly', language),
      `Analytics JSON:\n${contextJson}\n\nWrite the monthly report.`
    );
  }
}

/** Provider that never calls the network — used when Gemini is down or in tests. */
export class FallbackMoveAiProvider implements MoveAiProvider {
  async generateInsight(language: string, contextJson: string): Promise<MoveAiTextResult> {
    const context = JSON.parse(contextJson) as Record<string, unknown>;
    return { text: fallbackInsight(context, language), provider: 'fallback' };
  }

  async answerQuestion(
    _language: string,
    message: string,
    contextJson: string
  ): Promise<MoveAiTextResult> {
    const context = JSON.parse(contextJson) as Record<string, unknown>;
    return { text: fallbackChat(message, context), provider: 'fallback' };
  }

  async explainProjection(_language: string, contextJson: string): Promise<MoveAiTextResult> {
    const context = JSON.parse(contextJson) as Record<string, unknown>;
    return { text: fallbackProjection(context), provider: 'fallback' };
  }

  async generateWeeklySummary(_language: string, contextJson: string): Promise<MoveAiTextResult> {
    const context = JSON.parse(contextJson) as Record<string, unknown>;
    return { text: fallbackSummary('weekly', context), provider: 'fallback' };
  }

  async generateMonthlySummary(_language: string, contextJson: string): Promise<MoveAiTextResult> {
    const context = JSON.parse(contextJson) as Record<string, unknown>;
    return { text: fallbackSummary('monthly', context), provider: 'fallback' };
  }
}

export function getMoveAiProvider(): MoveAiProvider {
  return isGeminiConfigured() ? new GeminiMoveAiProvider() : new FallbackMoveAiProvider();
}

export {
  fallbackInsight,
  fallbackProjection,
  fallbackSummary,
  fallbackChat,
};
