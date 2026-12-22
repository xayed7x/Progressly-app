/** Part 5: model retry, broken streams, AI notification texts (with fallback), Plan my day. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeCtx, fakeSupabase } from './helpers/fake-supabase';

const generateContentStream = vi.fn();
const generateContent = vi.fn();
vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    models = { generateContentStream, generateContent };
  },
}));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({}) }));

const saveMessage = vi.fn(async () => {});
vi.mock('@/server/chat/conversation', () => ({
  getOrCreateConversation: async () => 'conv-1',
  listMessages: async () => [],
  saveMessage: (...a: unknown[]) => (saveMessage as unknown as (...x: unknown[]) => Promise<void>)(...a),
  findRecentConversation: async () => null,
}));
vi.mock('@/server/chat/context', () => ({ loadCoachContext: async () => 'DATA' }));

import { withRetryOnce } from '@/server/ai/gemini';
import { handleChatTurn } from '@/server/chat/service';
import { CHAT_CUT_OFF_NOTE } from '@/lib/chat/limits';
import { AI_TEXT_MAX_CHARS, buildAiPrompt, enrichWithAi, sanitizeAiText, type AiContext, type AiDeps } from '@/lib/push/ai';
import type { PlannedPush } from '@/lib/push/cron';
import { DEFAULT_PREFS } from '@/lib/push/rules';
import { eveningMessage } from '@/lib/push/messages';
import { fallbackPlan, validateAiPlan, type PlanInput } from '@/lib/plan';

const httpError = (status: number) => Object.assign(new Error(`{"error":{"code":${status}}}`), { status });

beforeEach(() => {
  generateContentStream.mockReset();
  generateContent.mockReset();
  saveMessage.mockClear();
  process.env.GEMINI_API_KEY = 'test-key';
});

describe('withRetryOnce', () => {
  it.each([429, 500, 503])('retries once on %i', async (status) => {
    const fn = vi.fn().mockRejectedValueOnce(httpError(status)).mockResolvedValueOnce('ok');
    await expect(withRetryOnce(fn, 0)).resolves.toBe('ok');
    expect(fn).toHaveBeenCalledTimes(2);
  });
  it('does not retry a 400, and gives up after one retry', async () => {
    const bad = vi.fn().mockRejectedValue(httpError(400));
    await expect(withRetryOnce(bad, 0)).rejects.toBeTruthy();
    expect(bad).toHaveBeenCalledTimes(1);
    const down = vi.fn().mockRejectedValue(httpError(503));
    await expect(withRetryOnce(down, 0)).rejects.toBeTruthy();
    expect(down).toHaveBeenCalledTimes(2);
  });
});

async function* chunks(parts: string[], failAfter = false) {
  for (const p of parts) yield { text: p };
  if (failAfter) throw httpError(503);
}

describe('chat turn', () => {
  const ctx = () => fakeCtx(fakeSupabase({}, { consume_chat_message: [{ allowed: true, used: 1 }] }));

  it('retries once when the model is overloaded before the first token', async () => {
    generateContentStream.mockRejectedValueOnce(httpError(503)).mockResolvedValueOnce(chunks(['Hello ', 'there']));
    vi.useFakeTimers();
    const pending = handleChatTurn(ctx(), 'hi');
    await vi.advanceTimersByTimeAsync(1000);
    const res = await pending;
    vi.useRealTimers();
    expect(generateContentStream).toHaveBeenCalledTimes(2);
    expect(await res.text()).toBe('Hello there');
    expect(saveMessage).toHaveBeenCalledTimes(2); // my message + the finished answer
  });

  it('ends a broken stream with a visible note and does not store the partial answer', async () => {
    generateContentStream.mockResolvedValueOnce(chunks(['Half an ans'], true));
    const res = await handleChatTurn(ctx(), 'hi');
    const text = await res.text();
    expect(text.startsWith('Half an ans')).toBe(true);
    expect(text.endsWith(CHAT_CUT_OFF_NOTE)).toBe(true);
    expect(CHAT_CUT_OFF_NOTE).toBe('(answer cut off - please ask again)');
    expect(saveMessage).toHaveBeenCalledTimes(1); // only the user's message
  });
});

describe('AI notification texts', () => {
  it('keeps only usable text: one line, <=140 chars, no links', () => {
    expect(sanitizeAiText('  "You have 26m of 6h. A 25 minute block now keeps today alive."\n')).toBe('You have 26m of 6h. A 25 minute block now keeps today alive.');
    expect(sanitizeAiText('Visit https://example.com now')).toBeNull();
    expect(sanitizeAiText('')).toBeNull();
    const long = 'First sentence that is nice and short enough. ' + 'x'.repeat(200);
    const cut = sanitizeAiText(long)!;
    expect(cut.length).toBeLessThanOrEqual(AI_TEXT_MAX_CHARS);
    expect(cut).toBe('First sentence that is nice and short enough.');
    expect(sanitizeAiText('y'.repeat(300))).toBeNull(); // no sentence to cut at
  });

  it('puts only numbers, subjects and exam days in the prompt', () => {
    const p = buildAiPrompt({ kind: 'evening_reminder', studiedMinutes: 26, targetMinutes: 600, examDays: 64, subjects: ['Physics', 'Math'] });
    expect(p).toContain('Studied today: 26m');
    expect(p).toContain('Daily target: 10h');
    expect(p).toContain('Days until exam: 64');
    expect(p).toContain('Subjects: Physics, Math');
    expect(p).not.toMatch(/email|@|user|id/i);
  });

  const plan = (uid: string): PlannedPush => ({
    target: { userId: uid, timeZone: 'Asia/Dhaka', prefs: DEFAULT_PREFS, sentToday: 0, lastRefAt: null, subs: [{ endpoint: 'e', p256dh: 'k', auth: 'a' }] },
    type: 'evening_reminder',
    ref: '2026-12-22',
    payload: eveningMessage(26, 600),
  });
  const ctxs = new Map<string, AiContext>([
    ['u1', { uid: 'u1', subjects: ['Physics'], exam_days: 64, today_minutes: 26, yesterday_minutes: 400, target_minutes: 600, week_minutes: 900 }],
  ]);
  const deps = (over: Partial<AiDeps> = {}): AiDeps => ({
    localDate: () => '2026-12-22',
    consume: async () => true,
    generate: async () => 'You are at 26m of 10h. One 25 minute Physics block fits right now.',
    ...over,
  });

  it('uses the AI text as the body', async () => {
    const { plans, stats } = await enrichWithAi([plan('u1')], ctxs, deps());
    expect(plans[0].payload.body).toBe('You are at 26m of 10h. One 25 minute Physics block fits right now.');
    expect(stats).toEqual({ tried: 1, used: 1, quota_used_up: 0, model_failed: 0 });
  });

  it('falls back to the template when the model fails, returns junk, or throws', async () => {
    const template = plan('u1').payload;
    for (const generate of [async () => null, async () => 'see http://spam.example', async () => { throw new Error('boom'); }]) {
      const { plans, stats } = await enrichWithAi([plan('u1')], ctxs, deps({ generate }));
      expect(plans[0].payload).toEqual(template);
      expect(stats.used).toBe(0);
      expect(stats.model_failed).toBe(1);
    }
  });

  it('falls back (and never calls the model) once the 3 texts of the day are used', async () => {
    let used = 0;
    const generate = vi.fn(async () => 'A friendly and specific text about 26m of studying today.');
    const consume = async () => ++used <= 3;
    const results = [];
    for (let i = 0; i < 5; i++) results.push((await enrichWithAi([plan('u1')], ctxs, deps({ consume, generate }))).plans[0]);
    expect(generate).toHaveBeenCalledTimes(3);
    expect(results.slice(3).every((p) => p.payload.body === plan('u1').payload.body)).toBe(true);
  });

  it('does nothing for people without context (evening needs their numbers)', async () => {
    const { plans, stats } = await enrichWithAi([plan('nobody')], ctxs, deps());
    expect(plans[0].payload).toEqual(plan('nobody').payload);
    expect(stats.tried).toBe(0);
  });
});

describe('Plan my day', () => {
  const input = (over: Partial<PlanInput> = {}): PlanInput => ({
    subjects: ['Physics', 'Math', 'Biology'],
    targetMinutes: 360,
    studiedMinutes: 60,
    nowMinutes: 9 * 60 + 2,
    examDays: 64,
    weekBySubject: { Physics: 300, Math: 40, Biology: 120 },
    ...over,
  });

  it('fallback: covers exactly what is left, least-studied subject first, with breaks', () => {
    const blocks = fallbackPlan(input());
    expect(blocks.reduce((s, b) => s + b.minutes, 0)).toBe(300);
    expect(blocks[0]).toMatchObject({ subject: 'Math', start: '09:05' });
    expect(blocks.map((b) => b.subject)).toEqual(['Math', 'Biology', 'Physics', 'Math', 'Biology']);
    expect(blocks[1].start).toBe('10:15'); // 09:05 + 60 + 10 break
    expect(fallbackPlan(input({ studiedMinutes: 360 }))).toEqual([]);
  });

  it('fallback never plans past 23:30', () => {
    const blocks = fallbackPlan(input({ nowMinutes: 22 * 60, studiedMinutes: 0 }));
    for (const b of blocks) {
      const [h, m] = b.start.split(':').map(Number);
      expect(h * 60 + m + b.minutes).toBeLessThanOrEqual(23 * 60 + 30);
    }
  });

  it('accepts a good AI answer and rejects bad ones', () => {
    const good = JSON.stringify({ blocks: [
      { subject: 'math', minutes: 90, start: '09:30' },
      { subject: 'Physics', minutes: 60, start: '11:15' },
    ] });
    expect(validateAiPlan(good, input())).toEqual([
      { subject: 'Math', minutes: 90, start: '09:30' },
      { subject: 'Physics', minutes: 60, start: '11:15' },
    ]);
    const bad = (blocks: unknown) => validateAiPlan({ blocks }, input());
    expect(bad([{ subject: 'Chess', minutes: 60, start: '10:00' }])).toBeNull(); // unknown subject
    expect(bad([{ subject: 'Math', minutes: 60, start: '07:00' }])).toBeNull(); // in the past
    expect(bad([{ subject: 'Math', minutes: 90, start: '10:00' }, { subject: 'Physics', minutes: 60, start: '11:00' }])).toBeNull(); // overlap
    expect(bad([{ subject: 'Math', minutes: 400, start: '10:00' }])).toBeNull(); // too long
    expect(bad([{ subject: 'Math', minutes: 180, start: '10:00' }, { subject: 'Physics', minutes: 180, start: '14:00' }])).toBeNull(); // far over what is left
    expect(validateAiPlan('not json', input())).toBeNull();
    expect(bad([])).toBeNull();
  });
});
