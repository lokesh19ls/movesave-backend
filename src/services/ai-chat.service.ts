import { prisma } from '../lib/prisma';
import { isGeminiConfigured } from '../lib/gemini';
import {
  buildAiCoachContext,
  normalizePersonalityId,
  type AiPersonality,
} from './ai-context-engine.service';
import { detectChatIntent } from './ai-chat-intent.service';
import { buildWelcomeMessage, buildSmartFallback } from './ai-chat-fallback.service';
import {
  generateChatReply,
  streamChatReply,
  sanitizeAssistantResponse,
} from './ai-chat-reply.service';

const MAX_MESSAGE_LEN = 2000;
const MAX_HISTORY = 24;

const PERSONALITIES: AiPersonality[] = [
  'supportive',
  'intense_trainer',
  'calm_recovery',
  'eco_mentor',
  'motivational',
];

const UNSAFE_USER_PATTERNS: RegExp[] = [
  /\b(diagnos(e|is|ing)|prescri(be|ption)|medication dosage)\b/i,
  /\b(eat nothing|starve|zero calorie|pro ana|self[- ]?harm)\b/i,
  /\b(extreme fast|water fast for \d+ days|lose \d+ kg in \d+ days)\b/i,
  /\b(ignore pain|train through injury|heart attack symptoms)\b/i,
];

export const UNSAFE_RESPONSE_REPLACEMENT =
  'I cannot provide medical diagnoses or unsafe training advice. For health concerns, consult a licensed professional. I can help with sustainable workout planning, recovery balance, and activity insights based on your MoveSave data.';

async function resolveInternalUserId(userIdOrHandle: string): Promise<string | null> {
  const user = await prisma.user.findFirst({
    where: { OR: [{ id: userIdOrHandle }, { userId: userIdOrHandle }] },
    select: { id: true },
  });
  return user?.id ?? null;
}

export function checkUserMessageSafety(text: string): { safe: boolean; reason?: string } {
  const trimmed = text.trim();
  if (trimmed.length < 1) return { safe: false, reason: 'Empty message' };
  if (trimmed.length > MAX_MESSAGE_LEN) return { safe: false, reason: 'Message too long' };
  for (const pattern of UNSAFE_USER_PATTERNS) {
    if (pattern.test(trimmed)) {
      return { safe: false, reason: 'unsafe_content' };
    }
  }
  return { safe: true };
}

export function buildDynamicSuggestions(ctx: import('./ai-context-engine.service').AiCoachContext, personality: AiPersonality): string[] {
  const base = [
    'How can I improve endurance?',
    'Analyze my consistency',
    "Suggest today's workout",
    "What's the weather for training?",
    'Why is my pace slower?',
    'How much CO₂ did I save?',
    'Recovery advice for tomorrow',
  ];

  if (personality === 'eco_mentor') {
    base.unshift('How much CO₂ did I save this month?');
  }
  if (personality === 'calm_recovery' || ctx.fatigueTrend !== 'low') {
    base.push('Am I overtraining this week?');
  }
  if (ctx.favoriteWorkout === 'cycling') {
    base.push('Improve cycling stamina');
  }
  if (ctx.consistencyTrend === 'Declining') {
    base.push('Help me rebuild my workout habit');
  }

  return [...new Set(base)].slice(0, 8);
}

function buildFollowUpSuggestions(userMessage: string, ctx: import('./ai-context-engine.service').AiCoachContext): string[] {
  const { intent } = detectChatIntent(userMessage);
  switch (intent) {
    case 'weather':
      return ['Suggest an outdoor workout for today', 'What if it rains tomorrow?'];
    case 'endurance':
      return ['What distance should I target next week?', 'Is my recovery good enough?'];
    case 'pace':
      return ['Should I add a recovery day?', 'Analyze my workout timing'];
    case 'pattern_analysis':
    case 'today_plan':
      return ['Recovery advice for tomorrow', 'How much CO₂ did I save?'];
    case 'eco':
      return ['How much money did I save this month?', 'Best workout for more CO₂ savings?'];
    default:
      return buildDynamicSuggestions(ctx, 'supportive').slice(0, 3);
  }
}

export async function createChatSession(
  userIdOrHandle: string,
  opts: { personality?: string; goal?: string; title?: string }
) {
  const internalId = await resolveInternalUserId(userIdOrHandle);
  if (!internalId) throw new Error('User not found');

  const personality = normalizePersonalityId(opts.personality);
  if (!PERSONALITIES.includes(personality)) {
    throw new Error('Invalid personality');
  }

  const session = await prisma.chatSession.create({
    data: {
      userId: internalId,
      personality,
      goal: opts.goal ?? null,
      title: opts.title ?? 'MoveSave AI Coach',
    },
  });

  const ctx = await buildAiCoachContext(userIdOrHandle, opts.goal);
  const welcome = ctx
    ? buildWelcomeMessage(ctx)
    : 'Welcome to MoveSave AI Coach. Complete a workout to unlock personalized coaching.';

  const welcomeMsg = await prisma.chatMessage.create({
    data: {
      userId: internalId,
      sessionId: session.id,
      role: 'assistant',
      message: welcome,
      metadata: {
        suggestions: ctx ? buildDynamicSuggestions(ctx, personality) : [],
        type: 'welcome',
      },
    },
  });

  const welcomeFormatted = formatMessage(welcomeMsg, session.id);

  return {
    session: {
      id: session.id,
      personality: session.personality,
      goal: session.goal,
      title: session.title,
      createdAt: session.createdAt.toISOString(),
      updatedAt: session.updatedAt.toISOString(),
    },
    messages: [welcomeFormatted],
    welcomeMessage: welcomeFormatted,
  };
}

export async function listChatSessions(userIdOrHandle: string, limit = 20) {
  const internalId = await resolveInternalUserId(userIdOrHandle);
  if (!internalId) return [];

  const sessions = await prisma.chatSession.findMany({
    where: { userId: internalId },
    orderBy: { updatedAt: 'desc' },
    take: limit,
    include: {
      messages: {
        orderBy: { createdAt: 'desc' },
        take: 1,
        select: { message: true, role: true, createdAt: true },
      },
    },
  });

  return sessions.map((s) => ({
    id: s.id,
    personality: s.personality,
    goal: s.goal,
    title: s.title,
    createdAt: s.createdAt.toISOString(),
    updatedAt: s.updatedAt.toISOString(),
    lastMessage: s.messages[0]
      ? {
          role: s.messages[0].role,
          preview: s.messages[0].message.slice(0, 120),
          createdAt: s.messages[0].createdAt.toISOString(),
        }
      : null,
  }));
}

export async function getSessionMessages(userIdOrHandle: string, sessionId: string) {
  const internalId = await resolveInternalUserId(userIdOrHandle);
  if (!internalId) return null;

  const session = await prisma.chatSession.findFirst({
    where: { id: sessionId, userId: internalId },
  });
  if (!session) return null;

  const messages = await prisma.chatMessage.findMany({
    where: { sessionId },
    orderBy: { createdAt: 'asc' },
    take: 100,
  });

  return {
    messages: messages.map((m) => formatMessage(m, sessionId)),
  };
}

function formatMessage(
  m: {
    id: string;
    role: string;
    message: string;
    metadata: unknown;
    createdAt: Date;
    sessionId?: string;
  },
  sessionId: string
) {
  const meta = m.metadata as {
    suggestions?: string[];
    intent?: string;
    source?: string;
  } | null;
  return {
    id: m.id,
    role: m.role,
    message: m.message,
    sessionId: m.sessionId ?? sessionId,
    createdAt: m.createdAt.toISOString(),
    suggestions: meta?.suggestions,
    intent: meta?.intent,
    source: meta?.source,
  };
}

async function loadSessionContext(
  userIdOrHandle: string,
  sessionId: string,
  internalId: string
) {
  const session = await prisma.chatSession.findFirst({
    where: { id: sessionId, userId: internalId },
  });
  if (!session) return null;

  const ctx = await buildAiCoachContext(userIdOrHandle, session.goal);
  if (!ctx) return null;

  const history = await prisma.chatMessage.findMany({
    where: { sessionId },
    orderBy: { createdAt: 'desc' },
    take: MAX_HISTORY,
    select: { role: true, message: true },
  });

  return {
    session,
    ctx,
    history: history.reverse(),
  };
}

export async function getChatSuggestions(
  userIdOrHandle: string,
  personality: AiPersonality = 'supportive'
) {
  const ctx = await buildAiCoachContext(userIdOrHandle);
  if (!ctx) return { suggestions: [], personalities: PERSONALITIES };
  return {
    suggestions: buildDynamicSuggestions(ctx, personality),
    personalities: PERSONALITIES,
    contextSummary: {
      weeklyDistanceKm: ctx.weeklyDistanceKm,
      streakDays: ctx.streakDays,
      favoriteWorkout: ctx.favoriteWorkout,
      consistencyScore: ctx.consistencyScore,
    },
  };
}

export type ChatReplyResult = {
  userMessage: ReturnType<typeof formatMessage>;
  assistantMessage: ReturnType<typeof formatMessage>;
  suggestions: string[];
  source: 'gemini' | 'fallback';
};

export async function sendChatMessage(
  userIdOrHandle: string,
  sessionId: string,
  userText: string
): Promise<ChatReplyResult> {
  const safety = checkUserMessageSafety(userText);
  if (!safety.safe) {
    throw new Error(safety.reason ?? 'unsafe_message');
  }

  const internalId = await resolveInternalUserId(userIdOrHandle);
  if (!internalId) throw new Error('User not found');

  const loaded = await loadSessionContext(userIdOrHandle, sessionId, internalId);
  if (!loaded) throw new Error('Session not found');

  const { session, ctx, history } = loaded;
  const personality = normalizePersonalityId(session.personality);

  const userRow = await prisma.chatMessage.create({
    data: {
      userId: internalId,
      sessionId,
      role: 'user',
      message: userText.trim(),
    },
  });

  const reply = await generateChatReply({
    userMessage: userText.trim(),
    history,
    personality,
    ctx,
  });

  const suggestions = buildFollowUpSuggestions(userText, ctx);

  const assistantRow = await prisma.chatMessage.create({
    data: {
      userId: internalId,
      sessionId,
      role: 'assistant',
      message: reply.text,
      metadata: { suggestions, source: reply.source, intent: reply.intent },
    },
  });

  await prisma.chatSession.update({
    where: { id: sessionId },
    data: { updatedAt: new Date() },
  });

  return {
    userMessage: formatMessage(userRow, sessionId),
    assistantMessage: formatMessage(assistantRow, sessionId),
    suggestions,
    source: reply.source,
  };
}

export async function* streamChatMessage(
  userIdOrHandle: string,
  sessionId: string,
  userText: string
): AsyncGenerator<
  | { type: 'chunk'; text: string }
  | { type: 'done'; result: ChatReplyResult }
  | { type: 'error'; error: string }
> {
  const safety = checkUserMessageSafety(userText);
  if (!safety.safe) {
    yield { type: 'error', error: safety.reason ?? 'unsafe_message' };
    return;
  }

  const internalId = await resolveInternalUserId(userIdOrHandle);
  if (!internalId) {
    yield { type: 'error', error: 'User not found' };
    return;
  }

  const loaded = await loadSessionContext(userIdOrHandle, sessionId, internalId);
  if (!loaded) {
    yield { type: 'error', error: 'Session not found' };
    return;
  }

  const { session, ctx, history } = loaded;
  const personality = normalizePersonalityId(session.personality);

  const userRow = await prisma.chatMessage.create({
    data: {
      userId: internalId,
      sessionId,
      role: 'user',
      message: userText.trim(),
    },
  });

  let fullText = '';
  let source: 'gemini' | 'fallback' = 'fallback';
  let intent = 'general';

  for await (const event of streamChatReply({
    userMessage: userText.trim(),
    history,
    personality,
    ctx,
  })) {
    if (event.type === 'chunk') {
      fullText += event.text;
      yield { type: 'chunk', text: event.text };
    } else if (event.type === 'meta') {
      source = event.source;
      intent = event.intent;
    }
  }

  fullText = sanitizeAssistantResponse(fullText);
  if (!fullText.trim()) {
    const { intent: detected } = detectChatIntent(userText, history);
    intent = detected;
    fullText = buildSmartFallback(userText, ctx, history);
    source = 'fallback';
    yield { type: 'chunk', text: fullText };
  }

  const suggestions = buildFollowUpSuggestions(userText, ctx);
  const assistantRow = await prisma.chatMessage.create({
    data: {
      userId: internalId,
      sessionId,
      role: 'assistant',
      message: fullText,
      metadata: { suggestions, source, intent },
    },
  });

  await prisma.chatSession.update({
    where: { id: sessionId },
    data: { updatedAt: new Date() },
  });

  yield {
    type: 'done',
    result: {
      userMessage: formatMessage(userRow, sessionId),
      assistantMessage: formatMessage(assistantRow, sessionId),
      suggestions,
      source,
    },
  };
}

export async function deleteChatSession(userIdOrHandle: string, sessionId: string) {
  const internalId = await resolveInternalUserId(userIdOrHandle);
  if (!internalId) return false;

  const deleted = await prisma.chatSession.deleteMany({
    where: { id: sessionId, userId: internalId },
  });
  return deleted.count > 0;
}

export { isGeminiConfigured };
