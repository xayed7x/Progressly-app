import { describe, expect, it } from 'vitest';
import { computeEffectiveDate } from '@/lib/time/effective-date';
import { todayInTimeZone } from '@/lib/time';

const TZ = 'Asia/Dhaka'; // UTC+6, no DST
const SLEEP = 7;

// Evening of Dec 20 in Dhaka: some work and a night sleep that ends at 04:30 on Dec 21.
const daytime = { effective_date: '2026-12-20', start_time: '09:00:00', end_time: '17:00:00', category_id: 1 };
const nightSleep = { effective_date: '2026-12-20', start_time: '22:00:00', end_time: '04:30:00', category_id: SLEEP };

const at = (iso: string) => new Date(iso);

describe('effective date in Asia/Dhaka', () => {
  it('uses the USER timezone for "today", not the server clock', () => {
    // 18:30Z on Dec 20 is already 00:30 on Dec 21 in Dhaka.
    expect(todayInTimeZone(TZ, at('2026-12-20T18:30:00Z'))).toBe('2026-12-21');
    expect(todayInTimeZone('UTC', at('2026-12-20T18:30:00Z'))).toBe('2026-12-20');
  });

  it('just after midnight (00:30) the user is still living Dec 20', () => {
    const r = computeEffectiveDate({
      now: at('2026-12-20T18:30:00Z'),
      timeZone: TZ,
      sleepCategoryIds: [SLEEP],
      activities: [daytime],
    });
    expect(r.today).toBe('2026-12-21');
    expect(r.effectiveDate).toBe('2026-12-20');
  });

  it('at 05:00 with the night sleep logged and finished, the new day has started', () => {
    const r = computeEffectiveDate({
      now: at('2026-12-20T23:00:00Z'), // 05:00 Dec 21 in Dhaka
      timeZone: TZ,
      sleepCategoryIds: [SLEEP],
      activities: [daytime, nightSleep],
    });
    expect(r.today).toBe('2026-12-21');
    expect(r.effectiveDate).toBe('2026-12-21');
  });

  it('at 05:00 WITHOUT a logged night sleep it is still Dec 20', () => {
    const r = computeEffectiveDate({
      now: at('2026-12-20T23:00:00Z'),
      timeZone: TZ,
      sleepCategoryIds: [SLEEP],
      activities: [daytime],
    });
    expect(r.effectiveDate).toBe('2026-12-20');
  });

  it('after local noon with nothing logged for the new date it rolls over anyway', () => {
    const r = computeEffectiveDate({
      now: at('2026-12-21T06:30:00Z'), // 12:30 Dec 21 in Dhaka
      timeZone: TZ,
      sleepCategoryIds: [SLEEP],
      activities: [daytime],
    });
    expect(r.effectiveDate).toBe('2026-12-21');
  });

  it('is never in the future', () => {
    const r = computeEffectiveDate({
      now: at('2026-12-20T05:00:00Z'), // 11:00 Dec 20
      timeZone: TZ,
      sleepCategoryIds: [SLEEP],
      activities: [{ ...daytime, effective_date: '2026-12-25' }],
    });
    expect(r.effectiveDate <= r.today).toBe(true);
  });
});
