import {
  GoogleGenerativeAI,
  type Content,
  type Part,
  type GenerateContentStreamResult,
} from '@google/generative-ai';

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

/**
 * Free-tier default: Flash Lite models that still have quota.
 * Gemini 2.0 Flash is 0/0 on free tier and causes constant 429s.
 * Prefer Flash Lite (higher free RPD on current AI Studio limits).
 */
const GEMINI_MODEL = process.env.GEMINI_MODEL ?? 'gemini-2.5-flash-lite';
const GEMINI_MODEL_FALLBACKS = [
  'gemini-2.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash',
];

export function isGeminiConfigured(): boolean {
  return Boolean(GEMINI_API_KEY && GEMINI_API_KEY.length > 10);
}

export type GeminiContent = {
  role: 'user' | 'model';
  parts: { text: string }[];
};

function getClient(): GoogleGenerativeAI {
  if (!isGeminiConfigured()) {
    throw new Error('GEMINI_API_KEY is not configured');
  }
  return new GoogleGenerativeAI(GEMINI_API_KEY!);
}

function modelsToTry(): string[] {
  return [...new Set([GEMINI_MODEL, ...GEMINI_MODEL_FALLBACKS])];
}

function toSdkContents(contents: GeminiContent[]): Content[] {
  return contents.map((c) => ({
    role: c.role,
    parts: c.parts as Part[],
  }));
}

/** Retry next model on missing model OR free-tier quota exhaustion. */
function shouldTryNextModel(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  return (
    lower.includes('404') ||
    lower.includes('not found') ||
    lower.includes('not_found') ||
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('too many requests')
  );
}

async function withModelFallback<T>(run: (modelName: string) => Promise<T>): Promise<T> {
  let lastError: unknown;
  for (const modelName of modelsToTry()) {
    try {
      return await run(modelName);
    } catch (err) {
      if (shouldTryNextModel(err)) {
        console.warn(`[Gemini] model ${modelName} failed, trying next:`, err instanceof Error ? err.message : err);
        lastError = err;
        continue;
      }
      throw err;
    }
  }
  throw lastError ?? new Error('No Gemini model available');
}

export async function generateGeminiJson<T>(systemPrompt: string, userPrompt: string): Promise<T> {
  return withModelFallback(async (modelName) => {
    const model = getClient().getGenerativeModel({
      model: modelName,
      systemInstruction: systemPrompt,
      generationConfig: {
        temperature: 0.75,
        maxOutputTokens: 2048,
        responseMimeType: 'application/json',
      },
    });

    const result = await model.generateContent(userPrompt);
    const text = result.response.text();
    if (!text) throw new Error('Gemini returned empty response');
    return JSON.parse(text) as T;
  });
}

export async function generateGeminiText(
  systemPrompt: string,
  contents: GeminiContent[],
  options?: { temperature?: number; maxOutputTokens?: number }
): Promise<string> {
  return withModelFallback(async (modelName) => {
    const model = getClient().getGenerativeModel({
      model: modelName,
      systemInstruction: systemPrompt,
      generationConfig: {
        temperature: options?.temperature ?? 0.8,
        maxOutputTokens: options?.maxOutputTokens ?? 1024,
      },
    });

    const result = await model.generateContent({ contents: toSdkContents(contents) });
    const text = result.response.text();
    if (!text) throw new Error('Gemini returned empty response');
    return text;
  });
}

/** Stream cumulative text chunks from Gemini. */
export async function* streamGeminiText(
  systemPrompt: string,
  contents: GeminiContent[]
): AsyncGenerator<string> {
  let streamResult: GenerateContentStreamResult | null = null;
  let lastError: unknown;

  for (const modelName of modelsToTry()) {
    try {
      const model = getClient().getGenerativeModel({
        model: modelName,
        systemInstruction: systemPrompt,
        generationConfig: {
          temperature: 0.8,
          maxOutputTokens: 1024,
        },
      });
      streamResult = await model.generateContentStream({ contents: toSdkContents(contents) });
      break;
    } catch (err) {
      if (shouldTryNextModel(err)) {
        console.warn(`[Gemini] stream model ${modelName} failed, trying next:`, err instanceof Error ? err.message : err);
        lastError = err;
        continue;
      }
      throw err;
    }
  }

  if (!streamResult) {
    throw lastError ?? new Error('No Gemini model available for streaming');
  }

  let accumulated = '';
  for await (const chunk of streamResult.stream) {
    try {
      const delta = chunk.text();
      if (delta) {
        accumulated += delta;
        yield accumulated;
      }
    } catch {
      // blocked or empty chunk
    }
  }
}
