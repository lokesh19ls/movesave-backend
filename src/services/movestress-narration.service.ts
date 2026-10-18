import { generateGeminiText, isGeminiConfigured, type GeminiContent } from '../lib/gemini';
import { prisma } from '../lib/prisma';
import type { MoveStressChatBody, MoveStressNarrateBody } from '../schemas/moveai.schema';
import {
  buildMoveStressChatSystemPrompt,
  buildMoveStressNarrateSystemPrompt,
} from './moveai-prompts';

/** Keys that must never be forwarded to Gemini. */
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
  'appName',
  'appNames',
  'packageName',
  'packageNames',
  'packages',
  'events',
  'usageEvents',
  'rawEvents',
  'hourlyBins',
  'foregroundApps',
  'notifications',
  'keystrokes',
]);

const NARRATION_MAX_CHARS = 900;
const CHAT_MAX_CHARS = 500;

export type MoveStressTextResult = { text: string } | null;

export function sanitizeMoveStressContext(raw: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (BLOCKED_CONTEXT_KEYS.has(key)) continue;
    const lower = key.toLowerCase();
    if (lower.includes('email') || lower.includes('phone') || lower.includes('package')) continue;
    out[key] = sanitizeValue(key, value);
  }
  return out;
}

function sanitizeValue(key: string, value: unknown): unknown {
  if (typeof value === 'string') return value.slice(0, key === 'instructions' ? 500 : 500);
  if (Array.isArray(value)) {
    const cap = key === 'instructions' ? 20 : 20;
    return value.slice(0, cap).map((item) => {
      if (Array.isArray(item) || (item && typeof item === 'object')) {
        return sanitizeMoveStressContext(
          Array.isArray(item) ? { value: item } : (item as Record<string, unknown>)
        );
      }
      if (typeof item === 'string') return item.slice(0, 500);
      return item;
    });
  }
  if (value && typeof value === 'object') {
    return sanitizeMoveStressContext(value as Record<string, unknown>);
  }
  return value;
}

function instructionLines(context: Record<string, unknown>): string[] {
  const raw = context.instructions;
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (typeof item === 'string') return item.trim();
      if (item && typeof item === 'object' && 'value' in item) {
        const value = (item as { value?: unknown }).value;
        return typeof value === 'string' ? value.trim() : '';
      }
      return '';
    })
    .filter((line) => line.length > 0);
}

/** Integers Gemini may say. Instruction text is not a source of numbers. */
export function allowedMoveStressNumbers(context: Record<string, unknown>): Set<number> {
  const allowed = new Set<number>();
  collectNumbers(context, allowed);
  return allowed;
}

function collectNumbers(value: unknown, into: Set<number>): void {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const rounded = Math.round(value);
    into.add(rounded);
    const abs = Math.abs(rounded);
    if (abs >= 60) {
      into.add(Math.floor(abs / 60));
      into.add(abs % 60);
    }
    return;
  }
  if (typeof value === 'string') {
    for (const match of value.matchAll(/\d+/g)) {
      into.add(Number.parseInt(match[0], 10));
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectNumbers(item, into);
    return;
  }
  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      if (key === 'instructions') continue;
      collectNumbers(child, into);
    }
  }
}

/**
 * Same rejection rules the phone applies before it will speak a reply.
 * Numbers 0–2 are allowed so short counts in ordinary sentences are not treated as invented metrics.
 */
export function acceptMoveStressSpeech(
  text: string,
  context: Record<string, unknown>,
  options: { narration: boolean }
): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (trimmed.length > (options.narration ? NARRATION_MAX_CHARS : CHAT_MAX_CHARS)) return false;
  const lower = trimmed.toLowerCase();
  if (
    lower.includes('did not exercise') ||
    lower.includes("didn't exercise") ||
    lower.includes('didn’t exercise')
  ) {
    return false;
  }
  if (
    lower.includes('you are stressed') ||
    lower.includes("you're stressed") ||
    lower.includes('you’re stressed') ||
    lower.includes('diagnosis') ||
    lower.includes('diagnose') ||
    lower.includes('disorder') ||
    lower.includes('stress score')
  ) {
    return false;
  }
  if (trimmed.includes('%')) return false;
  const level = typeof context.level === 'string' ? context.level.toLowerCase() : '';
  if (level !== 'extreme' && /\bextreme\b/i.test(trimmed)) return false;
  const incomplete = context.dayComplete === false || context.level == null;
  if (incomplete && lower.includes('wellness-pattern level')) return false;
  const allowed = allowedMoveStressNumbers(context);
  for (const match of trimmed.matchAll(/\d+/g)) {
    const value = Number.parseInt(match[0], 10);
    if (value >= 3 && !allowed.has(value)) return false;
  }
  return true;
}

function spokenText(raw: string): string {
  let text = raw.trim();
  text = text.replace(/^```(?:\w+)?\s*/i, '').replace(/\s*```$/, '').trim();
  if (
    (text.startsWith('"') && text.endsWith('"')) ||
    (text.startsWith('“') && text.endsWith('”'))
  ) {
    text = text.slice(1, -1).trim();
  }
  return text;
}

function geminiModelName(): string {
  return process.env.GEMINI_MODEL ?? 'gemini-1.5-flash';
}

async function recordUsage(options: {
  userId: string;
  endpoint: string;
  provider: string;
  model?: string;
  success: boolean;
  inputChars: number;
  outputChars: number;
}) {
  try {
    await prisma.moveAiUsage.create({
      data: {
        userId: options.userId,
        endpoint: options.endpoint,
        provider: options.provider,
        model: options.model,
        success: options.success,
        cached: false,
        inputChars: options.inputChars,
        outputChars: options.outputChars,
      },
    });
  } catch {
    console.error('[MoveStress] usage log failed');
  }
}

export async function narrateMoveStressReview(
  userId: string,
  body: MoveStressNarrateBody
): Promise<{ text: string }> {
  const context = sanitizeMoveStressContext(body.context);
  const localScript = body.localScript.trim();
  const instructions = instructionLines(context);
  const contextJson = JSON.stringify(context);
  let text = localScript;
  let provider = 'fallback';
  let model: string | undefined;
  let success = false;

  if (isGeminiConfigured()) {
    try {
      const generated = spokenText(
        await generateGeminiText(
          buildMoveStressNarrateSystemPrompt(body.language, instructions),
          [
            {
              role: 'user',
              parts: [
                {
                  text: `Context JSON:\n${contextJson}\n\nlocalScript:\n${localScript}`,
                },
              ],
            },
          ],
          { temperature: 0.4, maxOutputTokens: 512 }
        )
      );
      if (acceptMoveStressSpeech(generated, context, { narration: true })) {
        text = generated;
        provider = 'gemini';
        model = geminiModelName();
        success = true;
      }
    } catch {
      console.error('[MoveStress] narrate failed, using local script');
    }
  }

  await recordUsage({
    userId,
    endpoint: 'movestress-narrate',
    provider,
    model,
    success,
    inputChars: contextJson.length + localScript.length,
    outputChars: text.length,
  });

  return { text };
}

export async function chatMoveStressReview(
  userId: string,
  body: MoveStressChatBody
): Promise<MoveStressTextResult> {
  if (!isGeminiConfigured()) return null;
  const context = sanitizeMoveStressContext(body.context);
  const instructions = instructionLines(context);
  const contextJson = JSON.stringify(context);
  const contents = toGeminiContents(body.history, contextJson, body.message);

  try {
    const generated = spokenText(
      await generateGeminiText(
        buildMoveStressChatSystemPrompt(body.language, instructions),
        contents,
        { temperature: 0.4, maxOutputTokens: 256 }
      )
    );
    const accepted = acceptMoveStressSpeech(generated, context, { narration: false });
    await recordUsage({
      userId,
      endpoint: 'movestress-chat',
      provider: accepted ? 'gemini' : 'fallback',
      model: geminiModelName(),
      success: accepted,
      inputChars: contextJson.length + body.message.length,
      outputChars: accepted ? generated.length : 0,
    });
    return accepted ? { text: generated } : null;
  } catch {
    console.error('[MoveStress] chat failed');
    return null;
  }
}

function toGeminiContents(
  history: MoveStressChatBody['history'],
  contextJson: string,
  message: string
): GeminiContent[] {
  const contents: GeminiContent[] = [];
  for (const turn of history) {
    const role: GeminiContent['role'] = turn.role === 'assistant' ? 'model' : 'user';
    if (contents.length === 0 && role === 'model') continue;
    const previous = contents[contents.length - 1];
    if (previous && previous.role === role) {
      previous.parts[0].text = `${previous.parts[0].text}\n${turn.text}`;
      continue;
    }
    contents.push({ role, parts: [{ text: turn.text }] });
  }

  const question = `Context JSON:\n${contextJson}\n\nUser question:\n${message}`;
  const last = contents[contents.length - 1];
  if (last?.role === 'user') {
    last.parts[0].text = `${last.parts[0].text}\n${question}`;
  } else {
    contents.push({ role: 'user', parts: [{ text: question }] });
  }
  return contents;
}
