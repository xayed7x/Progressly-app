import 'server-only';
import type { Ctx } from './context';
import { unwrap } from './errors';
import { computeEffectiveDate, type EffectiveDateResult, type ManualEndDay } from '@/lib/time/effective-date';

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

/** The user's current study day, computed in THEIR timezone with THEIR day-start hour. */
export async function getEffectiveDate(ctx: Ctx): Promise<EffectiveDateResult> {
  const session = await loadSessionRow(ctx);
  return computeEffectiveDate({
    now: ctx.now,
    timeZone: ctx.timeZone,
    dayStartHour: ctx.dayStartHour,
    manualEndDay: manualEndDayFrom(session),
  });
}
