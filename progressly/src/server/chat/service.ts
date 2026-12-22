import 'server-only';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import type { Ctx } from '../context';
import { ApiError } from '../errors';
import { COACH_SYSTEM_PROMPT } from '@/lib/chat/prompt';
import { buildChatContents } from '@/lib/chat/history';
import { resolveChatModel, supportsThinkingOff } from '@/lib/chat/model';
import { describeModelError } from '@/lib/chat/errors';
import { withRetryOnce } from '../ai/gemini';
import {
  CHAT_BUSY_MESSAGE,
  CHAT_CUT_OFF_NOTE,
  CHAT_FAILURE_MESSAGE,
  CHAT_HISTORY_MESSAGES,
  CHAT_LIMIT_MESSAGE,
  CHAT_MAX_MESSAGE_CHARS,
  CHAT_MAX_OUTPUT_TOKENS,
  CHAT_QUOTA_MESSAGE,
} from '@/lib/chat/limits';
import { consumeChatMessage } from './usage';
import { loadCoachContext } from './context';
import { findRecentConversation, getOrCreateConversation, listMessages, saveMessage } from './conversation';

const bodySchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, 'Please type a message.')
    .max(CHAT_MAX_MESSAGE_CHARS, `Messages can be at most ${CHAT_MAX_MESSAGE_CHARS} characters.`),
});

export function parseChatBody(body: unknown): string {
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    throw new ApiError(400, parsed.error.issues[0]?.message ?? 'Invalid message.', 'bad_request');
  }
  return parsed.data.message;
}

/** Maps any model/SDK failure to a friendly message. Never exposes raw error text to the user. */
export function friendlyModelError(error: unknown): ApiError {
  const info = describeModelError(error);
  // Logged so an invalid key (kind: invalid_key) can be told apart from a bad request
  // (kind: bad_request). Only provider codes + the provider's own message are logged -
  // never the user's message, history or the data block.
  if (info.kind === 'quota') {
    // Free-tier quota: log only the status code and the error reason.
    console.error('[chat] model quota', { status: info.httpStatus, reason: info.reason ?? info.status });
    return new ApiError(503, CHAT_QUOTA_MESSAGE, 'ai_quota');
  }
  console.error('[chat] model call failed', {
    status: info.httpStatus,
    googleStatus: info.status,
    reason: info.reason,
    kind: info.kind,
    message: info.message,
  });
  if (info.kind === 'unavailable') return new ApiError(503, CHAT_BUSY_MESSAGE, 'ai_busy');
  return new ApiError(502, CHAT_FAILURE_MESSAGE, 'ai_failed');
}

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error('[chat] GEMINI_API_KEY is not set');
    throw new ApiError(503, CHAT_FAILURE_MESSAGE, 'ai_unconfigured');
  }
  return new GoogleGenAI({ apiKey });
}

/**
 * Handles one chat turn. Returns a streaming text Response.
 * Errors that happen BEFORE the first token become proper JSON errors (429 for the
 * daily limit, 503/502 for model trouble); an error mid-stream aborts the stream so
 * the client shows its error state instead of a half answer.
 */
export async function handleChatTurn(ctx: Ctx, message: string): Promise<Response> {
  const client = getClient();

  const quota = await consumeChatMessage(ctx);
  if (!quota.allowed) throw new ApiError(429, CHAT_LIMIT_MESSAGE, 'chat_limit');

  const conversationId = await getOrCreateConversation(ctx);
  const [previous, dataBlock] = await Promise.all([
    listMessages(ctx, conversationId, CHAT_HISTORY_MESSAGES),
    loadCoachContext(ctx),
  ]);
  await saveMessage(ctx, conversationId, 'user', message);

  // Older unanswered user messages stay as context; the reply addresses `message`.
  const contents = buildChatContents(previous, message, CHAT_HISTORY_MESSAGES);

  // Log ids and counts only.
  console.info('[chat] turn', {
    userId: ctx.userId,
    conversationId,
    historyMessages: previous.length,
    usedToday: quota.used,
  });

  const model = resolveChatModel(process.env.GEMINI_MODEL);
  let iterator: AsyncIterator<{ text?: string }>;
  let first: IteratorResult<{ text?: string }>;
  try {
    // A 429/500/503 before the first token gets exactly one more try (nothing was streamed yet).
    const opened = await withRetryOnce(async () => {
      const stream = await client.models.generateContentStream({
        model,
        contents,
        config: {
          systemInstruction: `${COACH_SYSTEM_PROMPT}\n\n${dataBlock}`,
          maxOutputTokens: CHAT_MAX_OUTPUT_TOKENS,
          // Thinking tokens would eat into maxOutputTokens and truncate answers. Only sent
          // for models that accept it (others would reject the request).
          ...(supportsThinkingOff(model) ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
          temperature: 0.7,
        },
      });
      const it = stream[Symbol.asyncIterator]();
      return { it, firstChunk: await it.next() };
    });
    iterator = opened.it;
    first = opened.firstChunk;
  } catch (error) {
    throw friendlyModelError(error);
  }
  if (first.done || !first.value?.text) {
    // Nothing came back (e.g. blocked output).
    console.error('[chat] empty model response', { conversationId });
    throw new ApiError(502, CHAT_FAILURE_MESSAGE, 'ai_empty');
  }

  const encoder = new TextEncoder();
  const firstText = first.value.text;
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      let full = '';
      try {
        controller.enqueue(encoder.encode(firstText));
        full += firstText;
        for (;;) {
          const next = await iterator.next();
          if (next.done) break;
          const text = next.value?.text;
          if (text) {
            full += text;
            controller.enqueue(encoder.encode(text));
          }
        }
        // Only a complete answer is stored - never error text.
        await saveMessage(ctx, conversationId, 'assistant', full);
        controller.close();
      } catch (error) {
        friendlyModelError(error);
        // The answer broke off: say so in the text itself and close cleanly. The partial answer is NOT stored.
        try {
          controller.enqueue(encoder.encode(`${full ? '\n\n' : ''}${CHAT_CUT_OFF_NOTE}`));
          controller.close();
        } catch {
          /* the client already left */
        }
      }
    },
  });

  return new Response(body, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
    },
  });
}

/** The conversation shown in the UI (same reuse window as the model sees). */
export async function getChatHistory(ctx: Ctx) {
  const conversation = await findRecentConversation(ctx);
  if (!conversation) return { id: null, created_at: null, messages: [] };
  const rows = await listMessages(ctx, conversation.id, 50);
  return {
    id: conversation.id,
    created_at: conversation.created_at,
    messages: rows.map((m) => ({
      id: m.id,
      role: m.role === 'user' ? ('user' as const) : ('ai' as const),
      content: m.content,
      created_at: m.created_at,
    })),
  };
}
