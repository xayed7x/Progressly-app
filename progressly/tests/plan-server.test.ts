/** planMyDay: quota, AI answer, and the fallback when the AI is off / busy / wrong. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeCtx, fakeSupabase } from './helpers/fake-supabase';

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({}) }));
vi.mock('@/server/effective-date', () => ({ getEffectiveDate: async () => ({ today: '2026-12-22', effectiveDate: '2026-12-22' }) }));
vi.mock('@/server/study', () => ({
  loadStudy: async () => ({
    available: true,
    study: { profile: { subjects: ['Physics', 'Math'], exam_date: '2027-02-24', display_name: 'Z', daily_target_minutes: 360, show_live_status: true }, today_target_minutes: 360 },
  }),
}));
vi.mock('@/server/study-scope', () => ({ loadStudyScope: async () => ({ subjects: ['Physics', 'Math'], categories: new Map() }) }));
vi.mock('@/server/activities', () => ({
  listActivitiesBetween: async () => [{ effective_date: '2026-12-22', start_time: '08:00:00', end_time: '09:00:00', category: { name: 'Physics' } }],
}));
const generateText = vi.fn();
const configured = vi.fn(() => true);
vi.mock('@/server/ai/gemini', () => ({ generateText: (...a: unknown[]) => generateText(...a), geminiConfigured: () => configured() }));

import { planMyDay } from '@/server/plan';

// 10:00 UTC = 16:00 in Dhaka
const ctx = (rpc: unknown) => fakeCtx(fakeSupabase({}, { consume_plan_request: rpc }), { now: new Date('2026-12-22T04:00:00Z') });

beforeEach(() => {
  generateText.mockReset();
  configured.mockReturnValue(true);
});

describe('planMyDay', () => {
  it('returns the AI plan when it is valid', async () => {
    generateText.mockResolvedValue(JSON.stringify({ blocks: [{ subject: 'Math', minutes: 90, start: '10:30' }, { subject: 'Physics', minutes: 90, start: '12:30' }] }));
    const res = await planMyDay(ctx([{ allowed: true, used: 1 }]));
    expect(res.source).toBe('ai');
    expect(res.blocks).toHaveLength(2);
    expect(res.remaining_minutes).toBe(300);
    expect(res.used_today).toBe(1);
  });

  it('falls back to a plain split when the AI fails or answers badly', async () => {
    for (const answer of [null, 'not json', JSON.stringify({ blocks: [{ subject: 'Chess', minutes: 60, start: '12:00' }] })]) {
      generateText.mockResolvedValue(answer);
      const res = await planMyDay(ctx([{ allowed: true, used: 2 }]));
      expect(res.source).toBe('basic');
      expect(res.blocks.reduce((s, b) => s + b.minutes, 0)).toBe(300);
    }
  });

  it('refuses the 4th request of the day with 429 and never calls the model', async () => {
    const err = await planMyDay(ctx([{ allowed: false, used: 3 }])).catch((e) => e);
    expect(err.status).toBe(429);
    expect(generateText).not.toHaveBeenCalled();
  });

  it('works without the AI configured (no quota is spent)', async () => {
    configured.mockReturnValue(false);
    const supabase = fakeSupabase({}, {});
    const res = await planMyDay(fakeCtx(supabase, { now: new Date('2026-12-22T04:00:00Z') }));
    expect(res.source).toBe('basic');
    expect(supabase.rpcCalls).not.toContain('consume_plan_request');
  });
});
