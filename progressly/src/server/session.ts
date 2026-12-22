import 'server-only';
import { z } from 'zod';
import type { Ctx } from './context';
import { ApiError, badRequest, unwrap } from './errors';
import { getEffectiveDate, loadSessionRow, manualEndDayFrom } from './effective-date';
import { createActivity } from './activities';
import { loadStudyScope } from './study-scope';
import { isStaleTimer, planStop } from '@/lib/timer';
import type { ActivityDto } from '@/lib/types';
import { addDays, isValidDateStr, todayInTimeZone } from '@/lib/time';

// ------------------------------------------------------------- end my day
const endDaySchema = z.object({
  new_effective_date: z.string().refine(isValidDateStr, 'Invalid date.'),
});

/**
 * "End my day": advance the effective date manually (cross-device).
 * The new date must be after the current study day and at most tomorrow (their timezone):
 * you can end the evening early, but not skip days.
 */
export async function endDay(ctx: Ctx, input: unknown): Promise<{ effective_date: string }> {
  const parsed = endDaySchema.safeParse(input);
  if (!parsed.success) throw badRequest('Invalid date.');
  const date = parsed.data.new_effective_date;
  const today = todayInTimeZone(ctx.timeZone, ctx.now);
  const current = (await getEffectiveDate(ctx)).effectiveDate;
  if (date <= current || date > addDays(today, 1)) throw badRequest('Your day is already ended.');

  unwrap(
    'session.endDay',
    await ctx.supabase
      .from('user_sessions')
      .upsert(
        { user_id: ctx.userId, current_effective_date: date, ended_at: ctx.now.toISOString() },
        { onConflict: 'user_id' }
      )
      .select('id')
      .single()
  );
  const { effectiveDate } = await getEffectiveDate(ctx);
  return { effective_date: effectiveDate };
}

// ------------------------------------------------------------ active timer
const timerSchema = z.object({
  category_id: z.string().regex(/^(\d+|preset-.{1,60})$/, 'Invalid category.'),
  category_name: z.string().trim().min(1).max(60),
  start_time: z.string().refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid start time.'),
});

export type ActiveTimer = z.infer<typeof timerSchema>;

export async function getActiveTimer(ctx: Ctx): Promise<{ active_timer: ActiveTimer | null }> {
  return { active_timer: liveTimer(await loadSessionRow(ctx), ctx.now) };
}

/** Reads the stored timer; a forgotten (stale) one counts as no timer. */
function liveTimer(session: { active_timer: unknown } | null, now: Date): ActiveTimer | null {
  const parsed = timerSchema.safeParse(session?.active_timer);
  if (!parsed.success || isStaleTimer(parsed.data.start_time, now)) return null;
  return parsed.data;
}

export type StartResult = { active_timer: ActiveTimer; conflict: boolean };

/**
 * Starts the timer unless one is already running (e.g. on another device): then the running
 * one is returned with `conflict: true` and the caller adopts it. Re-sending the SAME timer
 * (same start time) is always fine. The write is conditional, so two devices tapping Start at
 * the same moment cannot both win.
 */
export async function startActiveTimer(ctx: Ctx, input: unknown): Promise<StartResult> {
  const parsed = timerSchema.safeParse(input);
  if (!parsed.success) throw badRequest('Invalid timer.');
  const timer = parsed.data;

  const session = await loadSessionRow(ctx);
  const existing = liveTimer(session, ctx.now);
  if (existing && existing.start_time !== timer.start_time) return { active_timer: existing, conflict: true };
  if (existing) return { active_timer: existing, conflict: false };

  if (session) {
    // No live timer: take the slot only if it is still free (or holds the same stale timer we read).
    const stored = timerSchema.safeParse(session.active_timer);
    let q = ctx.supabase.from('user_sessions').update({ active_timer: timer }).eq('user_id', ctx.userId);
    q = stored.success ? q.eq('active_timer->>start_time', stored.data.start_time) : q.is('active_timer', null);
    const updated = unwrap('timer.start', await q.select('id')) as { id: number }[] | null;
    if (updated && updated.length > 0) return { active_timer: timer, conflict: false };
    const winner = liveTimer(await loadSessionRow(ctx), ctx.now);
    if (winner) return { active_timer: winner, conflict: winner.start_time !== timer.start_time };
    throw new ApiError(409, 'Could not start the timer. Please try again.', 'conflict');
  }

  // First time this user has a session row. ended_at stays empty so it is never mistaken for "End day".
  const { effectiveDate } = await getEffectiveDate(ctx);
  const res = await ctx.supabase
    .from('user_sessions')
    .insert({ user_id: ctx.userId, current_effective_date: effectiveDate, ended_at: null, active_timer: timer })
    .select('id');
  if (res.error?.code === '23505') {
    // Another device created the row at the same moment.
    const winner = liveTimer(await loadSessionRow(ctx), ctx.now);
    if (winner) return { active_timer: winner, conflict: winner.start_time !== timer.start_time };
  }
  unwrap('timer.insert', res);
  return { active_timer: timer, conflict: false };
}

export async function clearActiveTimer(ctx: Ctx): Promise<void> {
  unwrap(
    'timer.clear',
    await ctx.supabase.from('user_sessions').update({ active_timer: null }).eq('user_id', ctx.userId).select('id')
  );
}

export interface StopResult {
  /** The saved session, or null when nothing was saved. */
  logged: ActivityDto | null;
  minutes: number;
  /** Why nothing was saved. */
  discarded: 'no_timer' | 'too_short' | 'too_long' | 'bad_start' | 'unknown_subject' | null;
}

/**
 * Stops the timer ON THE SERVER and saves the session:
 *  - the timer is claimed first (conditional clear), so two devices stopping at once save it once;
 *  - the session belongs to the study day it STARTED in, even if it ends after the day boundary;
 *  - under 1 minute (or a forgotten 16 h+ timer) is not saved.
 */
export async function stopActiveTimer(ctx: Ctx): Promise<StopResult> {
  const session = await loadSessionRow(ctx);
  const parsed = timerSchema.safeParse(session?.active_timer);
  if (!session || !parsed.success) return { logged: null, minutes: 0, discarded: 'no_timer' };
  const timer = parsed.data;

  // Claim: only the call that clears THIS timer goes on.
  const claimed = unwrap(
    'timer.claim',
    await ctx.supabase
      .from('user_sessions')
      .update({ active_timer: null })
      .eq('user_id', ctx.userId)
      .eq('active_timer->>start_time', timer.start_time)
      .select('id')
  ) as { id: number }[] | null;
  if (!claimed || claimed.length === 0) return { logged: null, minutes: 0, discarded: 'no_timer' };

  const plan = planStop({
    startIso: timer.start_time,
    now: ctx.now,
    timeZone: ctx.timeZone,
    dayStartHour: ctx.dayStartHour,
    manualEndDay: manualEndDayFrom(session),
  });
  if (plan.kind === 'discard') return { logged: null, minutes: 0, discarded: plan.reason };

  try {
    const scope = await loadStudyScope(ctx);
    const byId = /^\d+$/.test(timer.category_id) ? scope.categories.get(Number(timer.category_id)) : undefined;
    const category = byId ?? [...scope.categories.values()].find((c) => c.name.toLowerCase() === timer.category_name.toLowerCase());
    if (!category) return { logged: null, minutes: 0, discarded: 'unknown_subject' };
    const logged = await createActivity(ctx, {
      start_time: plan.start_time,
      end_time: plan.end_time,
      category_id: category.id,
      target_date: plan.effective_date,
    });
    return { logged, minutes: plan.minutes, discarded: null };
  } catch (error) {
    // Saving failed: put the timer back so nothing is lost, then report the error.
    await ctx.supabase.from('user_sessions').update({ active_timer: timer }).eq('user_id', ctx.userId).is('active_timer', null);
    throw error;
  }
}
