import { describe, expect, it } from 'vitest';
import { buildGeminiHistory } from '@/lib/chat/history';
import { buildCoachContext } from '@/lib/chat/context';
import { COACH_SYSTEM_PROMPT } from '@/lib/chat/prompt';

describe('buildGeminiHistory', () => {
  it('keeps only the last N messages', () => {
    const msgs = Array.from({ length: 15 }, (_, i) => ({
      role: i % 2 === 0 ? 'user' : 'assistant',
      content: `m${i}`,
    }));
    const out = buildGeminiHistory(msgs, 10);
    const text = out.map((c) => c.parts[0].text).join(' ');
    expect(text).toContain('m14');
    expect(text).not.toContain('m4');
  });

  it('alternates roles, merges same-role runs and starts with the user', () => {
    const out = buildGeminiHistory(
      [
        { role: 'assistant', content: 'hi' },
        { role: 'user', content: 'a' },
        { role: 'user', content: 'b' },
        { role: 'assistant', content: 'c' },
      ],
      10
    );
    expect(out.map((c) => c.role)).toEqual(['user', 'model']);
    expect(out[0].parts[0].text).toBe('a\n\nb');
  });
});

describe('coach prompt + context', () => {
  it('has the required safety rule and data-only rule, and no example numbers', () => {
    expect(COACH_SYSTEM_PROMPT).toMatch(/Only mention patterns or numbers that appear in the provided data/);
    expect(COACH_SYSTEM_PROMPT).toMatch(/self-harm/i);
    expect(COACH_SYSTEM_PROMPT).toMatch(/helpline/i);
    expect(COACH_SYSTEM_PROMPT).not.toMatch(/95%/);
    expect(COACH_SYSTEM_PROMPT).not.toMatch(/not an AI/i);
  });

  it('says so when there is no challenge, without inventing data', () => {
    const text = buildCoachContext({
      timeZone: 'Asia/Dhaka',
      today: '2026-12-20',
      effectiveDate: '2026-12-20',
      challenge: null,
      stats: null,
      metrics: [],
      dailyTotals: {},
      goals: [],
      targets: [],
    });
    expect(text).toContain('no active challenge');
    expect(text).toContain('nothing logged');
  });
});
