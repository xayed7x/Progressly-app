import 'server-only';
import { GoogleGenAI } from '@google/genai';
import { describeModelError, isRetryableModelError } from '@/lib/chat/errors';
import { resolveChatModel } from '@/lib/chat/model';

export function geminiConfigured(): boolean {
  return !!process.env.GEMINI_API_KEY;
}

export function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  return apiKey ? new GoogleGenAI({ apiKey }) : null;
}

export function geminiModel(): string {
  return resolveChatModel(process.env.GEMINI_MODEL);
}

const RETRY_DELAY_MS = 700;

/** Runs `fn`; on 429/500/503 waits a moment and tries exactly once more. Other errors are thrown at once. */
export async function withRetryOnce<T>(fn: () => Promise<T>, delayMs = RETRY_DELAY_MS): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (!isRetryableModelError(error)) throw error;
    await new Promise((r) => setTimeout(r, delayMs));
    return fn();
  }
}

export interface TextRequest {
  system: string;
  prompt: string;
  maxOutputTokens: number;
  /** Ask for a JSON answer (the caller still validates it). */
  json?: boolean;
  temperature?: number;
}

/**
 * One non-streaming model call with a single retry. Returns the text, or null on any failure.
 * Only the status code is logged - never the prompt or the answer.
 */
export async function generateText(req: TextRequest, tag: string): Promise<string | null> {
  const client = getGeminiClient();
  if (!client) return null;
  try {
    const res = await withRetryOnce(() =>
      client.models.generateContent({
        model: geminiModel(),
        contents: req.prompt,
        config: {
          systemInstruction: req.system,
          maxOutputTokens: req.maxOutputTokens,
          temperature: req.temperature ?? 0.6,
          ...(req.json ? { responseMimeType: 'application/json' } : {}),
        },
      })
    );
    const text = res.text?.trim();
    return text ? text : null;
  } catch (error) {
    console.warn(`[ai:${tag}] model call failed`, { status: describeModelError(error).httpStatus });
    return null;
  }
}
