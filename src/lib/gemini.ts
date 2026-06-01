import {
  GoogleGenerativeAI,
  type Content,
  type Part,
  type GenerateContentStreamResult,
} from '@google/generative-ai';

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_MODEL = process.env.GEMINI_MODEL ?? 'gemini-2.0-flash';
const GEMINI_MODEL_FALLBACKS = ['gemini-2.0-flash', 'gemini-1.5-flash-latest', 'gemini-1.5-flash'];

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

async function withModelFallback<T>(
  run: (modelName: string) => Promise<T>
): Promise<T> {
  let lastError: unknown;
  for (const modelName of modelsToTry()) {
    try {
      return await run(modelName);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('404') || msg.includes('not found') || msg.includes('NOT_FOUND')) {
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
  contents: GeminiContent[]
): Promise<string> {
  return withModelFallback(async (modelName) => {
    const model = getClient().getGenerativeModel({
      model: modelName,
      systemInstruction: systemPrompt,
      generationConfig: {
        temperature: 0.8,
        maxOutputTokens: 1024,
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
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('404') || msg.includes('not found') || msg.includes('NOT_FOUND')) {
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
