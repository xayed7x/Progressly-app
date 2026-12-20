import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CHAT_DAILY_LIMIT, CHAT_LIMIT_MESSAGE } from '@/lib/chat/limits';
import { fakeCtx, fakeSupabase } from './helpers/fake-supabase';

const generateContentStream = vi.fn();
vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    models = { generateContentStream };
  },
}));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({}) }));

import { consumeChatMessage } from '@/server/chat/usage';
import { handleChatTurn } from '@/server/chat/service';

beforeEach(() => {
  generateContentStream.mockReset();
  process.env.GEMINI_API_KEY = 'test-key';
});

describe('chat daily limit', () => {
  it('is 30 per day', () => {
    expect(CHAT_DAILY_LIMIT).toBe(30);
  });

  it('matches the constant inside the SQL function that enforces it', () => {
    const sql = readFileSync(
      path.resolve(__dirname, '../../migrations/005_user_settings_and_chat_usage.sql'),
      'utf8'
    );
    const match = sql.match(/v_limit\s+CONSTANT\s+integer\s*:=\s*(\d+)/i);
    expect(Number(match?.[1])).toBe(CHAT_DAILY_LIMIT);
  });

  it('reports allowed while under the limit', async () => {
    const supabase = fakeSupabase({}, { consume_chat_message: [{ allowed: true, used: 12 }] });
    await expect(consumeChatMessage(fakeCtx(supabase))).resolves.toEqual({
      allowed: true,
      used: 12,
      limit: 30,
    });
  });

  it('answers 429 with a friendly message once the limit is hit - and never calls the model', async () => {
    const supabase = fakeSupabase({}, { consume_chat_message: [{ allowed: false, used: 30 }] });
    const err = await handleChatTurn(fakeCtx(supabase), 'hello').catch((e) => e);

    expect(err.status).toBe(429);
    expect(err.message).toBe(CHAT_LIMIT_MESSAGE);
    expect(generateContentStream).not.toHaveBeenCalled();
    // No message was stored either.
    expect(supabase.calls.some((c) => c.op === 'insert')).toBe(false);
  });
});
