import { describe, expect, it } from 'vitest';
import { currentStreak, longestStreak } from '@/lib/challenge';

const day = (date: string, pct: number) => ({ date, overall_completion_pct: pct });
const THRESHOLD = 70;

describe('streaks count consecutive CALENDAR days', () => {
  const withGap = [
    day('2026-03-01', 100),
    day('2026-03-02', 90),
    // 2026-03-03 has NO row -> a miss
    day('2026-03-04', 100),
    day('2026-03-05', 80),
  ];

  it('a day with no metrics row breaks the streak', () => {
    expect(currentStreak(withGap, THRESHOLD, '2026-03-05')).toBe(2);
    expect(longestStreak(withGap, THRESHOLD, '2026-03-01', '2026-03-05')).toBe(2);
  });

  it('without the gap the streak is the full run', () => {
    const full = [...withGap, day('2026-03-03', 75)];
    expect(currentStreak(full, THRESHOLD, '2026-03-05')).toBe(5);
    expect(longestStreak(full, THRESHOLD, '2026-03-01', '2026-03-05')).toBe(5);
  });

  it('a below-threshold day also breaks it', () => {
    const pts = [day('2026-03-01', 100), day('2026-03-02', 69), day('2026-03-03', 100)];
    expect(currentStreak(pts, THRESHOLD, '2026-03-03')).toBe(1);
  });

  it("today still in progress doesn't reset the streak to 0", () => {
    const pts = [day('2026-03-01', 100), day('2026-03-02', 100)];
    expect(currentStreak(pts, THRESHOLD, '2026-03-03')).toBe(2);
    // ...but a missed YESTERDAY does.
    expect(currentStreak(pts, THRESHOLD, '2026-03-04')).toBe(0);
  });
});
