import 'server-only';
import type { Ctx } from './context';
import { unwrap } from './errors';
import { addDays, todayInTimeZone } from '@/lib/time';
import {
  computeEffectiveDate,
  type EffectiveDateResult,
  type EffectiveDateActivity,
  type ManualEndDay,
} from '@/lib/time/effective-date';

/** `timestamp without time zone` values are stored as UTC; parse them as such. */
export function parseUtcTimestamp(value: string): Date {
  return new Date(/[zZ]|[+-]\d{2}:?\d{2}$/.test(value) ? value : `${value}Z`);
}

export interface SessionRow {
  current_effective_date: string;
  ended_at: string | null;
  active_timer: unknown;
}

export async function loadSessionRow(ctx: Ctx): Promise<SessionRow | null> {
  return (unwrap(
    'session.load',
    await ctx.supabase
      .from('user_sessions')
      .select('current_effective_date, ended_at, active_timer')
      .eq('user_id', ctx.userId)
      .maybeSingle()
  ) ?? null) as SessionRow | null;
}

export function manualEndDayFrom(session: SessionRow | null): ManualEndDay | null {
  if (!session || !session.ended_at) return null;
  return { date: session.current_effective_date, endedAt: parseUtcTimestamp(session.ended_at) };
}

export async function loadSleepCategoryIds(ctx: Ctx): Promise<number[]> {
  const cats =
    unwrap('categories.sleep', await ctx.supabase.from('category').select('id, name').eq('user_id', ctx.userId)) ??
    [];
  return (cats as { id: number; name: string }[])
    .filter((c) => c.name.trim().toLowerCase() === 'sleep')
    .map((c) => c.id);
}

/** The user's current wake-to-wake day, computed in THEIR timezone. */
export async function getEffectiveDate(ctx: Ctx): Promise<EffectiveDateResult> {
  const today = todayInTimeZone(ctx.timeZone, ctx.now);
  const [sleepCategoryIds, session, recent] = await Promise.all([
    loadSleepCategoryIds(ctx),
    loadSessionRow(ctx),
    ctx.supabase
      .from('loggedactivity')
      .select('effective_date, start_time, end_time, category_id')
      .eq('user_id', ctx.userId)
      .gte('effective_date', addDays(today, -3))
      .order('id', { ascending: false })
      .limit(500),
  ]);

  return computeEffectiveDate({
    now: ctx.now,
    timeZone: ctx.timeZone,
    sleepCategoryIds,
    activities: (unwrap('effective.recent', recent) ?? []) as EffectiveDateActivity[],
    manualEndDay: manualEndDayFrom(session),
  });
}
