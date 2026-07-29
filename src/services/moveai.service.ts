import { prisma } from '../lib/prisma';
import type {
  MoveAiAcceptGoalBody,
  MoveAiChatBody,
  MoveAiExplainProjectionBody,
  MoveAiInsightBody,
  MoveAiSummaryBody,
} from '../schemas/moveai.schema';
import {
  FallbackMoveAiProvider,
  getMoveAiProvider,
  hashContext,
  sanitizeMoveAiContext,
  type MoveAiProvider,
  type MoveAiTextResult,
} from './moveai-provider';

const CRON_TZ = process.env.CRON_TIMEZONE ?? 'Asia/Kolkata';

function dayKeyInTz(date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: CRON_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function isoWeekKey(date = new Date()): string {
  // Approximate ISO week in CRON timezone via local calendar day
  const day = dayKeyInTz(date);
  const [y, m, d] = day.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

function monthKey(date = new Date()): string {
  return dayKeyInTz(date).slice(0, 7);
}

function projectionCacheKey(context: Record<string, unknown>): string {
  const projection = context.projection as { horizonDays?: number } | undefined;
  const horizon = projection?.horizonDays ?? 30;
  return `${dayKeyInTz()}:h${horizon}`;
}

async function recordUsage(options: {
  userId: string;
  endpoint: string;
  result: MoveAiTextResult;
  cached: boolean;
  inputChars: number;
}) {
  try {
    await prisma.moveAiUsage.create({
      data: {
        userId: options.userId,
        endpoint: options.endpoint,
        provider: options.result.provider,
        model: options.result.model,
        success: true,
        cached: options.cached,
        inputChars: options.inputChars,
        outputChars: options.result.text.length,
      },
    });
  } catch (err) {
    console.error('[MoveAI] usage log failed:', err);
  }
}

async function getCachedInsight(
  userId: string,
  kind: string,
  dayKey: string,
  language: string
) {
  return prisma.moveAiInsight.findUnique({
    where: {
      userId_kind_dayKey_language: { userId, kind, dayKey, language },
    },
  });
}

async function upsertCachedInsight(options: {
  userId: string;
  kind: string;
  dayKey: string;
  language: string;
  text: string;
  contextHash: string;
}) {
  return prisma.moveAiInsight.upsert({
    where: {
      userId_kind_dayKey_language: {
        userId: options.userId,
        kind: options.kind,
        dayKey: options.dayKey,
        language: options.language,
      },
    },
    create: {
      userId: options.userId,
      kind: options.kind,
      dayKey: options.dayKey,
      language: options.language,
      text: options.text,
      contextHash: options.contextHash,
    },
    update: {
      text: options.text,
      contextHash: options.contextHash,
    },
  });
}

async function generateWithFallback(
  primary: MoveAiProvider,
  run: (p: MoveAiProvider) => Promise<MoveAiTextResult>
): Promise<MoveAiTextResult> {
  try {
    const result = await run(primary);
    if (!result.text?.trim()) throw new Error('Empty MoveAI response');
    return result;
  } catch (err) {
    console.error('[MoveAI] provider error, using fallback:', err);
    const fallback = new FallbackMoveAiProvider();
    return run(fallback);
  }
}

export async function generateDailyInsight(userId: string, body: MoveAiInsightBody) {
  const context = sanitizeMoveAiContext(body.context);
  const language = body.language;
  const dayKey = dayKeyInTz();
  const contextHash = hashContext(context);
  const kind = 'insight';

  const cached = await getCachedInsight(userId, kind, dayKey, language);
  if (cached && (!cached.contextHash || cached.contextHash === contextHash)) {
    await recordUsage({
      userId,
      endpoint: 'insight',
      result: { text: cached.text, provider: 'fallback' },
      cached: true,
      inputChars: 0,
    });
    return { text: cached.text, cached: true };
  }

  const contextJson = JSON.stringify(context);
  const provider = getMoveAiProvider();
  const result = await generateWithFallback(provider, (p) =>
    p.generateInsight(language, contextJson)
  );

  await upsertCachedInsight({
    userId,
    kind,
    dayKey,
    language,
    text: result.text,
    contextHash,
  });
  await recordUsage({
    userId,
    endpoint: 'insight',
    result,
    cached: false,
    inputChars: contextJson.length,
  });

  return { text: result.text, cached: false };
}

export async function answerMoveAiChat(userId: string, body: MoveAiChatBody) {
  const context = sanitizeMoveAiContext(body.context);
  const language = body.language;
  const contextJson = JSON.stringify(context);
  const provider = getMoveAiProvider();
  const result = await generateWithFallback(provider, (p) =>
    p.answerQuestion(language, body.message, contextJson)
  );

  await recordUsage({
    userId,
    endpoint: 'chat',
    result,
    cached: false,
    inputChars: contextJson.length + body.message.length,
  });

  return { text: result.text, cached: false };
}

export async function explainProjection(userId: string, body: MoveAiExplainProjectionBody) {
  const context = sanitizeMoveAiContext(body.context);
  const language = body.language;
  const dayKey = projectionCacheKey(context);
  const contextHash = hashContext(context);
  const kind = 'projection';

  const cached = await getCachedInsight(userId, kind, dayKey, language);
  if (cached && (!cached.contextHash || cached.contextHash === contextHash)) {
    await recordUsage({
      userId,
      endpoint: 'explain-projection',
      result: { text: cached.text, provider: 'fallback' },
      cached: true,
      inputChars: 0,
    });
    return { text: cached.text, cached: true };
  }

  const contextJson = JSON.stringify(context);
  const provider = getMoveAiProvider();
  const result = await generateWithFallback(provider, (p) =>
    p.explainProjection(language, contextJson)
  );

  await upsertCachedInsight({
    userId,
    kind,
    dayKey,
    language,
    text: result.text,
    contextHash,
  });
  await recordUsage({
    userId,
    endpoint: 'explain-projection',
    result,
    cached: false,
    inputChars: contextJson.length,
  });

  return { text: result.text, cached: false };
}

export async function generateSummary(userId: string, body: MoveAiSummaryBody) {
  const context = sanitizeMoveAiContext(body.context);
  const language = body.language;
  const kind = body.period === 'weekly' ? 'summary_weekly' : 'summary_monthly';
  const dayKey = body.period === 'weekly' ? isoWeekKey() : monthKey();
  const contextHash = hashContext(context);

  const cached = await getCachedInsight(userId, kind, dayKey, language);
  if (cached) {
    await recordUsage({
      userId,
      endpoint: 'summary',
      result: { text: cached.text, provider: 'fallback' },
      cached: true,
      inputChars: 0,
    });
    return { text: cached.text, cached: true, period: body.period };
  }

  const contextJson = JSON.stringify(context);
  const provider = getMoveAiProvider();
  const result = await generateWithFallback(provider, (p) =>
    body.period === 'weekly'
      ? p.generateWeeklySummary(language, contextJson)
      : p.generateMonthlySummary(language, contextJson)
  );

  await upsertCachedInsight({
    userId,
    kind,
    dayKey,
    language,
    text: result.text,
    contextHash,
  });
  await recordUsage({
    userId,
    endpoint: 'summary',
    result,
    cached: false,
    inputChars: contextJson.length,
  });

  return { text: result.text, cached: false, period: body.period };
}

/**
 * Accept a MoveAI weekly goal.
 * Daily mission templates are fixed — this stores a MoveAI goal the app can track.
 * XP/MoveCoins continue to flow through existing workout + mission claim paths only.
 */
export async function acceptMoveAiGoal(userId: string, body: MoveAiAcceptGoalBody) {
  const existing = await prisma.moveAiGoal.findFirst({
    where: {
      userId,
      weekStart: body.weekStart,
      status: 'active',
    },
  });

  if (existing) {
    const updated = await prisma.moveAiGoal.update({
      where: { id: existing.id },
      data: {
        weeklySteps: body.weeklySteps,
        workouts: body.workouts,
        weeklyKm: body.weeklyKm,
      },
    });
    return {
      id: updated.id,
      weekStart: updated.weekStart,
      weeklySteps: updated.weeklySteps,
      workouts: updated.workouts,
      weeklyKm: updated.weeklyKm,
      status: updated.status,
      updated: true,
    };
  }

  const created = await prisma.moveAiGoal.create({
    data: {
      userId,
      weekStart: body.weekStart,
      weeklySteps: body.weeklySteps,
      workouts: body.workouts,
      weeklyKm: body.weeklyKm,
      status: 'active',
    },
  });

  return {
    id: created.id,
    weekStart: created.weekStart,
    weeklySteps: created.weeklySteps,
    workouts: created.workouts,
    weeklyKm: created.weeklyKm,
    status: created.status,
    updated: false,
  };
}

export async function listMoveAiGoals(userId: string, limit = 10) {
  const goals = await prisma.moveAiGoal.findMany({
    where: { userId },
    orderBy: { acceptedAt: 'desc' },
    take: Math.min(limit, 50),
  });

  return {
    goals: goals.map((g) => ({
      id: g.id,
      weekStart: g.weekStart,
      weeklySteps: g.weeklySteps,
      workouts: g.workouts,
      weeklyKm: g.weeklyKm,
      status: g.status,
      acceptedAt: g.acceptedAt.toISOString(),
      completedAt: g.completedAt?.toISOString() ?? null,
    })),
  };
}
