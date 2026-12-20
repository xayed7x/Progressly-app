import { describe, expect, it } from 'vitest';
import {
  challengeDayNumber,
  challengeEndDate,
  getChallengeProgress,
  shouldAutoComplete,
} from '@/lib/challenge';
import { getCurrentChallenge } from '@/server/challenges';
import { fakeCtx, fakeSupabase } from './helpers/fake-supabase';

const challenge = {
  start_date: '2026-01-01',
  duration_days: 100,
  end_date: challengeEndDate('2026-01-01', 100), // 2026-04-10
  status: 'active' as const,
};

describe('challenge day number', () => {
  it('computes the end date as start + duration - 1', () => {
    expect(challenge.end_date).toBe('2026-04-10');
  });

  it('is 1 on the start date and counts up', () => {
    expect(challengeDayNumber(challenge, '2026-01-01')).toBe(1);
    expect(challengeDayNumber(challenge, '2026-01-10')).toBe(10);
    expect(challengeDayNumber(challenge, '2026-04-10')).toBe(100);
  });

  it('is capped at duration_days after the end', () => {
    expect(challengeDayNumber(challenge, '2026-04-11')).toBe(100);
    expect(challengeDayNumber(challenge, '2026-12-20')).toBe(100);
  });

  it('never goes below 1 before the start', () => {
    expect(challengeDayNumber(challenge, '2025-12-25')).toBe(1);
  });
});

describe('challenge auto-complete', () => {
  it('completes only when today is PAST the end date', () => {
    expect(shouldAutoComplete(challenge, '2026-04-10')).toBe(false);
    expect(shouldAutoComplete(challenge, '2026-04-11')).toBe(true);
  });

  it('does not re-complete a finished challenge', () => {
    expect(shouldAutoComplete({ ...challenge, status: 'completed' as never }, '2026-12-20')).toBe(false);
  });

  it('reports a complete progress object (day 100 of 100, 0 remaining)', () => {
    const p = getChallengeProgress(challenge, '2026-12-20');
    expect(p).toMatchObject({ dayNumber: 100, totalDays: 100, daysRemaining: 0, isComplete: true });
  });

  it('getCurrentChallenge flips an expired active challenge to completed', async () => {
    const row = { id: 'c1', user_id: 'user-1', name: 'Test', commitments: [], success_threshold: 70, ...challenge };
    const supabase = fakeSupabase({
      challenges: { rows: [row], updated: { ...row, status: 'completed' } },
    });
    const view = await getCurrentChallenge(fakeCtx(supabase), '2026-12-20');

    expect(view?.state).toBe('completed');
    expect(view?.progress.dayNumber).toBe(100);
    expect(supabase.calls.some((c) => c.table === 'challenges' && c.op === 'update')).toBe(true);
  });

  it('leaves a running challenge alone', async () => {
    const row = { id: 'c1', user_id: 'user-1', name: 'Test', commitments: [], success_threshold: 70, ...challenge };
    const supabase = fakeSupabase({ challenges: { rows: [row] } });
    const view = await getCurrentChallenge(fakeCtx(supabase), '2026-02-01');

    expect(view?.state).toBe('active');
    expect(view?.progress.dayNumber).toBe(32);
    expect(supabase.calls.some((c) => c.op === 'update')).toBe(false);
  });
});
