import { describe, expect, it } from 'vitest';
import { clampPct, formatClock, formatMinutes } from '@/lib/format';
import { studiedMinutes, studyTargetMinutes } from '@/lib/study';
import type { Commitment } from '@/lib/types';

describe('format helpers', () => {
  it('formats minutes', () => {
    expect(formatMinutes(0)).toBe('0m');
    expect(formatMinutes(5)).toBe('5m');
    expect(formatMinutes(60)).toBe('1h');
    expect(formatMinutes(85)).toBe('1h 25m');
  });
  it('formats the live clock with stable widths', () => {
    expect(formatClock(82)).toBe('1m 22s');
    expect(formatClock(7)).toBe('7s');
    expect(formatClock(3910)).toBe('1h 05m 10s');
  });
  it('never shows more than 100%', () => {
    expect(clampPct(187)).toBe(100);
    expect(clampPct(-5)).toBe(0);
    expect(clampPct(NaN)).toBe(0);
    expect(clampPct(42.4)).toBe(42);
  });
});

describe('study summary', () => {
  const study = { name: 'Study' };
  it('sums only study-like categories', () => {
    expect(
      studiedMinutes([
        { start_time: '09:00:00', end_time: '10:30:00', category: study },
        { start_time: '11:00:00', end_time: '12:00:00', category: { name: 'Work' } },
        { start_time: '13:00:00', end_time: '13:30:00', category: null },
      ])
    ).toBe(90);
  });
  it('derives the target from study commitments', () => {
    const base = { id: 'a', frequency: 'daily', unit: 'hours', habit: 'x' } as const;
    const commitments = [
      { ...base, target: 3, category: 'Study' },
      { ...base, id: 'b', target: 30, unit: 'minutes', category: 'study' },
      { ...base, id: 'c', target: 8, category: 'Sleep' },
    ] as unknown as Commitment[];
    expect(studyTargetMinutes(commitments, '2026-01-05')).toBe(210);
    expect(studyTargetMinutes([], '2026-01-05')).toBeNull();
  });
});
