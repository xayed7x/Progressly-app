import { describe, expect, it } from 'vitest';
import { planStop, isStaleTimer } from '@/lib/timer';
import { startActiveTimer, stopActiveTimer, getActiveTimer } from '@/server/session';
import type { Ctx } from '@/server/context';

const DHAKA = 'Asia/Dhaka';
const at = (iso: string) => new Date(`${iso}+06:00`);

describe('planStop (pure rules)', () => {
  const base = { timeZone: DHAKA, dayStartHour: 4 };

  it('under 1 minute is never saved', () => {
    expect(planStop({ ...base, startIso: at('2026-12-20T10:00:00').toISOString(), now: at('2026-12-20T10:00:59') })).toEqual({ kind: 'discard', reason: 'too_short' });
  });

  it('30-60 seconds no longer fails with "start and end are the same"; it is simply dropped', () => {
    const r = planStop({ ...base, startIso: at('2026-12-20T10:00:05').toISOString(), now: at('2026-12-20T10:00:50') });
    expect(r.kind).toBe('discard');
  });

  it('1 minute 30 seconds -> 2 minutes, end = start + minutes exactly', () => {
    const r = planStop({ ...base, startIso: at('2026-12-20T10:00:10').toISOString(), now: at('2026-12-20T10:01:40') });
    expect(r).toMatchObject({ kind: 'log', minutes: 2, start_time: '10:00:00', end_time: '10:02:00', effective_date: '2026-12-20' });
  });

  it('a session that ENDS after the 04:00 boundary belongs to the day it STARTED in', () => {
    const r = planStop({ ...base, startIso: at('2026-12-21T03:30:00').toISOString(), now: at('2026-12-21T04:30:00') });
    expect(r).toMatchObject({ kind: 'log', minutes: 60, start_time: '03:30:00', end_time: '04:30:00', effective_date: '2026-12-20' });
  });

  it('a session across midnight keeps the evening\'s day and wraps the end time', () => {
    const r = planStop({ ...base, startIso: at('2026-12-20T23:30:00').toISOString(), now: at('2026-12-21T00:45:00') });
    expect(r).toMatchObject({ kind: 'log', minutes: 75, start_time: '23:30:00', end_time: '00:45:00', effective_date: '2026-12-20' });
  });

  it('after "End day" a session started later belongs to the new day; one started earlier does not', () => {
    const manualEndDay = { date: '2026-12-21', endedAt: at('2026-12-20T22:00:00') };
    const later = planStop({ ...base, manualEndDay, startIso: at('2026-12-20T22:30:00').toISOString(), now: at('2026-12-20T23:30:00') });
    const earlier = planStop({ ...base, manualEndDay, startIso: at('2026-12-20T21:00:00').toISOString(), now: at('2026-12-20T22:30:00') });
    expect(later).toMatchObject({ kind: 'log', effective_date: '2026-12-21' });
    expect(earlier).toMatchObject({ kind: 'log', effective_date: '2026-12-20' });
  });

  it('a forgotten timer (over 16 hours) is not saved and no longer blocks a new one', () => {
    const start = at('2026-12-19T08:00:00');
    const now = at('2026-12-20T10:00:00');
    expect(planStop({ ...base, startIso: start.toISOString(), now })).toEqual({ kind: 'discard', reason: 'too_long' });
    expect(isStaleTimer(start.toISOString(), now)).toBe(true);
    expect(isStaleTimer(at('2026-12-20T09:00:00').toISOString(), now)).toBe(false);
  });
});

/** A tiny stateful stand-in for the tables the timer touches (conditional updates behave like PostgREST). */
function world(initial: { active_timer: unknown | null; ended_at?: string | null } | null) {
  const state = {
    session: initial ? { id: 1, current_effective_date: '2026-12-20', ended_at: null, ...initial } : null,
    inserted: [] as Record<string, unknown>[],
    cleared: 0,
  };
  const subjects = [{ id: 7, name: 'Physics', color: '#4ECDC4', user_id: 'user-1' }];
  const from = (table: string) => {
    let op: 'select' | 'update' | 'insert' = 'select';
    let patch: Record<string, unknown> = {};
    const conds: ((row: Record<string, unknown>) => boolean)[] = [];
    const b: Record<string, unknown> = {};
    b.select = () => b;
    b.eq = (col: string, val: unknown) => {
      conds.push((r) => (col === 'active_timer->>start_time' ? (r.active_timer as { start_time?: string } | null)?.start_time === val : true));
      return b;
    };
    b.is = (col: string, val: unknown) => {
      conds.push((r) => r[col] === val);
      return b;
    };
    for (const m of ['neq', 'gte', 'lte', 'in', 'order', 'limit', 'range', 'not', 'or']) b[m] = () => b;
    b.update = (p: Record<string, unknown>) => ((op = 'update'), (patch = p), b);
    b.insert = (p: Record<string, unknown>) => ((op = 'insert'), (patch = p), b);
    b.upsert = b.insert;
    const result = () => {
      if (table === 'user_sessions') {
        if (op === 'select') return { data: state.session, error: null };
        if (op === 'update') {
          if (!state.session || !conds.every((c) => c(state.session as Record<string, unknown>))) return { data: [], error: null };
          Object.assign(state.session, patch);
          if (patch.active_timer === null) state.cleared++;
          return { data: [{ id: 1 }], error: null };
        }
        if (state.session) return { data: null, error: { code: '23505' } };
        state.session = { id: 1, current_effective_date: '2026-12-20', ended_at: null, active_timer: null, ...patch } as unknown as typeof state.session;
        return { data: [{ id: 1 }], error: null };
      }
      if (table === 'category') return { data: subjects, error: null };
      if (table === 'study_profiles') return { data: { subjects: ['Physics'] }, error: null };
      if (table === 'loggedactivity' && op === 'insert') {
        state.inserted.push(patch);
        return { data: { id: 99, activity_date: '', ...patch }, error: null };
      }
      return { data: table === 'challenges' ? [] : null, error: null };
    };
    b.single = () => Promise.resolve(result());
    b.maybeSingle = () => Promise.resolve(result());
    b.then = (resolve: (v: unknown) => unknown) => Promise.resolve(result()).then(resolve);
    return b;
  };
  const ctx = (now: Date): Ctx => ({
    supabase: { from } as unknown as Ctx['supabase'],
    userId: 'user-1',
    timeZone: DHAKA,
    dayStartHour: 4,
    weekStartDay: 6,
    now,
  });
  return { state, ctx };
}

const timer = (startIso: string) => ({ category_id: '7', category_name: 'Physics', start_time: startIso });

describe('timer on two devices', () => {
  it('device B starting while A is studying adopts A\'s timer instead of overwriting it', async () => {
    const a = timer(at('2026-12-20T10:00:00').toISOString());
    const w = world({ active_timer: a });
    const res = await startActiveTimer(w.ctx(at('2026-12-20T10:00:05')), timer(at('2026-12-20T10:00:05').toISOString()));
    expect(res.conflict).toBe(true);
    expect(res.active_timer.start_time).toBe(a.start_time);
    expect((w.state.session!.active_timer as { start_time: string }).start_time).toBe(a.start_time);
  });

  it('re-sending the same running timer is fine (no conflict)', async () => {
    const a = timer(at('2026-12-20T10:00:00').toISOString());
    const w = world({ active_timer: a });
    expect((await startActiveTimer(w.ctx(at('2026-12-20T10:05:00')), a)).conflict).toBe(false);
  });

  it('a forgotten timer does not block a new one', async () => {
    const w = world({ active_timer: timer(at('2026-12-18T08:00:00').toISOString()) });
    const fresh = timer(at('2026-12-20T10:00:00').toISOString());
    const res = await startActiveTimer(w.ctx(at('2026-12-20T10:00:00')), fresh);
    expect(res).toMatchObject({ conflict: false, active_timer: { start_time: fresh.start_time } });
    expect((await getActiveTimer(w.ctx(at('2026-12-20T10:00:00')))).active_timer?.start_time).toBe(fresh.start_time);
  });

  it('the first timer ever creates the session row WITHOUT a bogus "End day"', async () => {
    const w = world(null);
    await startActiveTimer(w.ctx(at('2026-12-20T10:00:00')), timer(at('2026-12-20T10:00:00').toISOString()));
    expect(w.state.session!.ended_at).toBeNull();
  });

  it('stopping saves the session once; the second device stopping the same timer saves nothing', async () => {
    const w = world({ active_timer: timer(at('2026-12-20T10:00:00').toISOString()) });
    const now = at('2026-12-20T10:30:00');
    const first = await stopActiveTimer(w.ctx(now));
    expect(first).toMatchObject({ discarded: null, minutes: 30 });
    expect(w.state.inserted).toHaveLength(1);
    expect(w.state.inserted[0]).toMatchObject({ category_id: 7, activity_name: 'Physics', start_time: '10:00:00', end_time: '10:30:00', effective_date: '2026-12-20' });
    const second = await stopActiveTimer(w.ctx(now));
    expect(second).toMatchObject({ logged: null, discarded: 'no_timer' });
    expect(w.state.inserted).toHaveLength(1);
  });

  it('stopping after the day boundary saves into the day the timer started in', async () => {
    const w = world({ active_timer: timer(at('2026-12-21T03:40:00').toISOString()) });
    await stopActiveTimer(w.ctx(at('2026-12-21T04:20:00')));
    expect(w.state.inserted[0]).toMatchObject({ effective_date: '2026-12-20', start_time: '03:40:00', end_time: '04:20:00' });
  });

  it('under one minute clears the timer and saves nothing', async () => {
    const w = world({ active_timer: timer(at('2026-12-20T10:00:00').toISOString()) });
    const res = await stopActiveTimer(w.ctx(at('2026-12-20T10:00:40')));
    expect(res).toMatchObject({ logged: null, discarded: 'too_short' });
    expect(w.state.inserted).toHaveLength(0);
    expect(w.state.session!.active_timer).toBeNull();
  });
});
