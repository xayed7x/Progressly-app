import { describe, expect, it } from 'vitest';
import { clampDayStartHour, computeEffectiveDate, studyDayOf } from '@/lib/time/effective-date';
import { todayInTimeZone } from '@/lib/time';

const TZ = 'Asia/Dhaka'; // UTC+6, no DST
const at = (iso: string) => new Date(iso);
/** A moment given as Dhaka wall-clock time. */
const dhaka = (iso: string) => new Date(`${iso}+06:00`);

describe('study day (starts at day_start_hour, default 04:00)', () => {
  it('uses the USER timezone for "today", not the server clock', () => {
    expect(todayInTimeZone(TZ, at('2026-12-20T18:30:00Z'))).toBe('2026-12-21');
    expect(todayInTimeZone('UTC', at('2026-12-20T18:30:00Z'))).toBe('2026-12-20');
  });

  it('00:30 is still the previous study day', () => {
    const r = computeEffectiveDate({ now: dhaka('2026-12-21T00:30:00'), timeZone: TZ });
    expect(r.today).toBe('2026-12-21');
    expect(r.effectiveDate).toBe('2026-12-20');
  });

  it('03:59 is the previous day, 04:00 starts the new one', () => {
    expect(computeEffectiveDate({ now: dhaka('2026-12-21T03:59:00'), timeZone: TZ }).effectiveDate).toBe('2026-12-20');
    expect(computeEffectiveDate({ now: dhaka('2026-12-21T04:00:00'), timeZone: TZ }).effectiveDate).toBe('2026-12-21');
  });

  it('does not depend on anything logged (no sleep detection)', () => {
    // 05:00 with nothing logged at all: the new day has simply started.
    expect(computeEffectiveDate({ now: dhaka('2026-12-21T05:00:00'), timeZone: TZ }).effectiveDate).toBe('2026-12-21');
  });

  it('honours a custom day start hour', () => {
    const input = { now: dhaka('2026-12-21T05:30:00'), timeZone: TZ };
    expect(computeEffectiveDate({ ...input, dayStartHour: 6 }).effectiveDate).toBe('2026-12-20');
    expect(computeEffectiveDate({ ...input, dayStartHour: 5 }).effectiveDate).toBe('2026-12-21');
    expect(computeEffectiveDate({ ...input, dayStartHour: 0 }).effectiveDate).toBe('2026-12-21');
  });

  it('clamps nonsense hours to 0-12 and falls back to 4', () => {
    expect(clampDayStartHour(99)).toBe(12);
    expect(clampDayStartHour(-3)).toBe(0);
    expect(clampDayStartHour('x')).toBe(4);
    expect(clampDayStartHour(4.9)).toBe(4);
  });

  it('studyDayOf places an instant on its study day', () => {
    expect(studyDayOf(dhaka('2026-12-21T03:30:00'), TZ, 4)).toBe('2026-12-20');
    expect(studyDayOf(dhaka('2026-12-21T04:30:00'), TZ, 4)).toBe('2026-12-21');
  });
});

describe('manual "End day"', () => {
  it('ends the evening early: 22:00 -> the next study day (tomorrow)', () => {
    const r = computeEffectiveDate({
      now: dhaka('2026-12-20T22:30:00'),
      timeZone: TZ,
      manualEndDay: { date: '2026-12-21', endedAt: dhaka('2026-12-20T22:00:00') },
    });
    expect(r.effectiveDate).toBe('2026-12-21');
    expect(r.reason).toBe('manual-end-day');
  });

  it('never goes backward and ignores dates further than tomorrow', () => {
    const now = dhaka('2026-12-20T10:00:00');
    expect(computeEffectiveDate({ now, timeZone: TZ, manualEndDay: { date: '2026-12-10', endedAt: now } }).effectiveDate).toBe('2026-12-20');
    expect(computeEffectiveDate({ now, timeZone: TZ, manualEndDay: { date: '2026-12-25', endedAt: now } }).effectiveDate).toBe('2026-12-20');
  });

  it('expires after 48 hours', () => {
    const r = computeEffectiveDate({
      now: dhaka('2026-12-22T23:00:00'),
      timeZone: TZ,
      manualEndDay: { date: '2026-12-21', endedAt: dhaka('2026-12-20T20:00:00') },
    });
    expect(r.effectiveDate).toBe('2026-12-22'); // base day is already later
  });
});
