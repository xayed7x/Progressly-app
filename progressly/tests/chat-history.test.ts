import { describe, expect, it } from 'vitest';
import { buildGeminiHistory, buildChatContents } from '@/lib/chat/history';
import { resolveChatModel, supportsThinkingOff } from '@/lib/chat/model';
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

import { describeModelError } from '@/lib/chat/errors';

describe('buildGeminiHistory alternation (invariant)', () => {
  const roles = ['user', 'assistant', 'ai', 'model', 'USER'];
  it('always alternates user/model and starts with user, for any input order', () => {
    for (let seed = 0; seed < 200; seed++) {
      let x = seed + 1;
      const rnd = () => (x = (x * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
      const msgs = Array.from({ length: 1 + Math.floor(rnd() * 12) }, (_, i) => ({
        role: roles[Math.floor(rnd() * roles.length)],
        content: rnd() < 0.1 ? '  ' : `m${i}`,
      }));
      const out = buildGeminiHistory(msgs, 1 + Math.floor(rnd() * 12));
      if (out.length > 0) expect(out[0].role).toBe('user');
      for (let i = 1; i < out.length; i++) expect(out[i].role).not.toBe(out[i - 1].role);
    }
  });

  it('returns [] when only model messages remain', () => {
    expect(buildGeminiHistory([{ role: 'assistant', content: 'hi' }], 10)).toEqual([]);
  });
});

describe('describeModelError', () => {
  it('recognises an invalid API key from the SDK JSON body', () => {
    const err = Object.assign(
      new Error(
        '{"error":{"code":400,"message":"API key not valid. Please pass a valid API key.","status":"INVALID_ARGUMENT","details":[{"@type":"type.googleapis.com/google.rpc.ErrorInfo","reason":"API_KEY_INVALID"}]}}'
      ),
      { status: 400 }
    );
    const info = describeModelError(err);
    expect(info.kind).toBe('invalid_key');
    expect(info.reason).toBe('API_KEY_INVALID');
    expect(info.status).toBe('INVALID_ARGUMENT');
    expect(info.httpStatus).toBe(400);
  });

  it('tells a plain bad request apart from an invalid key', () => {
    const err = Object.assign(
      new Error('{"error":{"code":400,"message":"Please ensure that multiturn requests alternate between user and model.","status":"INVALID_ARGUMENT"}}'),
      { status: 400 }
    );
    expect(describeModelError(err).kind).toBe('bad_request');
  });

  it('classifies quota and caps the message length', () => {
    expect(describeModelError({ status: 429, message: 'x'.repeat(1000) }).message!.length).toBeLessThan(250);
    expect(describeModelError({ status: 429, message: 'slow down' }).kind).toBe('quota');
    expect(describeModelError(undefined).httpStatus).toBe('unknown');
  });
});

describe('buildChatContents (answer the latest message)', () => {
  it('marks the newest message when older user messages were never answered', () => {
    const out = buildChatContents(
      [
        { role: 'assistant', content: 'hi' },
        { role: 'user', content: 'old unanswered' },
      ],
      'new question',
      10
    );
    expect(out).toHaveLength(1);
    expect(out[0].role).toBe('user');
    expect(out[0].parts[0].text).toContain('old unanswered');
    expect(out[0].parts[0].text).toMatch(/LATEST message[^\n]*\nnew question$/);
  });
  it('appends a plain user turn after a model reply', () => {
    const out = buildChatContents([{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }], 'c', 10);
    expect(out.map((c) => c.role)).toEqual(['user', 'model', 'user']);
    expect(out[2].parts[0].text).toBe('c');
  });
});

describe('model config', () => {
  it('defaults to flash-lite and honours GEMINI_MODEL', () => {
    expect(resolveChatModel(undefined)).toBe('gemini-2.5-flash-lite');
    expect(resolveChatModel('  ')).toBe('gemini-2.5-flash-lite');
    expect(resolveChatModel('gemini-2.0-flash')).toBe('gemini-2.0-flash');
  });
  it('sends thinkingConfig only to models that accept it', () => {
    expect(supportsThinkingOff('gemini-2.5-flash-lite')).toBe(true);
    expect(supportsThinkingOff('gemini-2.5-flash')).toBe(true);
    expect(supportsThinkingOff('gemini-2.5-pro')).toBe(false);
    expect(supportsThinkingOff('gemini-2.0-flash')).toBe(false);
    expect(supportsThinkingOff('gemma-3-27b-it')).toBe(false);
  });
  it('has the language rule and keeps the safety rule', () => {
    expect(COACH_SYSTEM_PROMPT).toMatch(/Banglish \/ Roman Bangla\), reply in natural, simple Bangla/);
    expect(COACH_SYSTEM_PROMPT).toMatch(/self-harm/i);
  });
});
