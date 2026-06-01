import {
  generateGeminiText,
  isGeminiConfigured,
  streamGeminiText,
  type GeminiContent,
} from '../lib/gemini';
import type { AiCoachContext, AiPersonality } from './ai-context-engine.service';
import { detectChatIntent } from './ai-chat-intent.service';
import { buildChatSystemPrompt } from './ai-chat-prompts';
import { buildSmartFallback } from './ai-chat-fallback.service';

const UNSAFE_RESPONSE_PATTERNS: RegExp[] = [
  /\b(diagnos(e|is|ing)|prescri(be|ption)|medication dosage)\b/i,
  /\b(eat nothing|starve|zero calorie)\b/i,
];

export function sanitizeAssistantResponse(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return '';
  for (const pattern of UNSAFE_RESPONSE_PATTERNS) {
    if (pattern.test(trimmed)) {
      return 'I cannot provide medical diagnoses or unsafe advice. I can help with workout planning, recovery, and your MoveSave activity data.';
    }
  }
  const introPatterns = [
    /Ask me about endurance, recovery, pace/i,
    /Ask me anything about workouts, weather/i,
    /you logged \d+(\.\d+)? km and \d+ workouts this week with a \d+-day streak/i,
    /Hi \*\*[^*]+\*\* — you logged/i,
  ];
  if (introPatterns.some((p) => p.test(trimmed)) && trimmed.length < 320) {
    return '';
  }
  return trimmed;
}

/** Wrap the latest user turn so Gemini answers the exact question. */
export function buildGeminiContents(
  history: { role: string; message: string }[],
  userMessage: string
): GeminiContent[] {
  const normalized = normalizeHistoryForGemini(history, userMessage);
  const last = normalized[normalized.length - 1];
  if (last?.role === 'user') {
    last.parts[0].text =
      `Answer this question directly and completely:\n"${userMessage.trim()}"\n\n` +
      `Use my MoveSave workout data from the system instructions. Do not give a generic weekly summary unless I asked for it.`;
  }
  return normalized;
}

/** Gemini requires history to start with `user` and alternate roles. */
export function normalizeHistoryForGemini(
  history: { role: string; message: string }[],
  newUserMessage: string
): GeminiContent[] {
  const turns: GeminiContent[] = history
    .filter((h) => (h.role === 'user' || h.role === 'assistant') && h.message?.trim())
    .map((h) => ({
      role: h.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: h.message.trim() }],
    }));

  while (turns.length > 0 && turns[0].role === 'model') {
    turns.shift();
  }

  const merged: GeminiContent[] = [];
  for (const turn of turns) {
    const last = merged[merged.length - 1];
    if (last && last.role === turn.role) {
      last.parts[0].text += `\n\n${turn.parts[0].text}`;
    } else {
      merged.push({ role: turn.role, parts: [{ text: turn.parts[0].text }] });
    }
  }

  const trimmedNew = newUserMessage.trim();
  const last = merged[merged.length - 1];
  if (!(last?.role === 'user' && last.parts[0].text === trimmedNew)) {
    merged.push({ role: 'user', parts: [{ text: trimmedNew }] });
  }

  if (merged.length === 0) {
    merged.push({ role: 'user', parts: [{ text: trimmedNew }] });
  }

  return merged;
}

export interface GenerateReplyInput {
  userMessage: string;
  history: { role: string; message: string }[];
  personality: AiPersonality;
  ctx: AiCoachContext;
}

export interface GenerateReplyOutput {
  text: string;
  source: 'gemini' | 'fallback';
  intent: string;
  geminiError?: string;
}

export async function generateChatReply(input: GenerateReplyInput): Promise<GenerateReplyOutput> {
  const { userMessage, history, personality, ctx } = input;
  const { intent } = detectChatIntent(userMessage, history);
  const systemPrompt = buildChatSystemPrompt(ctx, personality, userMessage, intent);
  const contents = buildGeminiContents(history, userMessage);
  const fallback = () => buildSmartFallback(userMessage, ctx, history);

  if (isGeminiConfigured()) {
    try {
      const raw = await generateGeminiText(systemPrompt, contents);
      const cleaned = sanitizeAssistantResponse(raw);
      if (cleaned.length >= 15) {
        return { text: cleaned, source: 'gemini', intent };
      }
      console.warn('Gemini empty/intro-like, using smart fallback', { intent });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('Gemini chat error:', msg);
      return { text: fallback(), source: 'fallback', intent, geminiError: msg };
    }
  }

  return { text: fallback(), source: 'fallback', intent };
}

export async function* streamChatReply(
  input: GenerateReplyInput
): AsyncGenerator<
  | { type: 'chunk'; text: string }
  | { type: 'meta'; intent: string; source: 'gemini' | 'fallback' }
> {
  const { userMessage, history, personality, ctx } = input;
  const { intent } = detectChatIntent(userMessage, history);
  const systemPrompt = buildChatSystemPrompt(ctx, personality, userMessage, intent);
  const contents = buildGeminiContents(history, userMessage);
  const fallback = () => buildSmartFallback(userMessage, ctx, history);

  if (!isGeminiConfigured()) {
    const text = fallback();
    yield { type: 'meta', intent, source: 'fallback' };
    yield { type: 'chunk', text };
    return;
  }

  try {
    let accumulated = '';
    for await (const chunk of streamGeminiText(systemPrompt, contents)) {
      if (chunk.startsWith(accumulated)) {
        const delta = chunk.slice(accumulated.length);
        accumulated = chunk;
        if (delta) yield { type: 'chunk', text: delta };
      } else {
        accumulated += chunk;
        yield { type: 'chunk', text: chunk };
      }
    }

    const cleaned = sanitizeAssistantResponse(accumulated);
    if (cleaned.length >= 15) {
      yield { type: 'meta', intent, source: 'gemini' };
      return;
    }
    console.warn('Gemini stream empty/intro-like, fallback', { intent });
  } catch (err) {
    console.error('Gemini stream error:', err);
  }

  const text = fallback();
  yield { type: 'meta', intent, source: 'fallback' };
  yield { type: 'chunk', text };
}
