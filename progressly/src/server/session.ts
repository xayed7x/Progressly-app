import 'server-only';
import { z } from 'zod';
import type { Ctx } from './context';
import { badRequest, unwrap } from './errors';
import { getEffectiveDate, loadSessionRow } from './effective-date';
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
  const session = await loadSessionRow(ctx);
  const parsed = timerSchema.safeParse(session?.active_timer);
  return { active_timer: parsed.success ? parsed.data : null };
}

async function writeTimer(ctx: Ctx, timer: ActiveTimer | null): Promise<void> {
  const updated = unwrap(
    'timer.update',
    await ctx.supabase
      .from('user_sessions')
      .update({ active_timer: timer })
      .eq('user_id', ctx.userId)
      .select('id')
  ) as { id: number }[] | null;
  if (updated && updated.length > 0) return;
  if (timer === null) return; // nothing to clear

  // First time this user has a session row: seed it with their CURRENT day so
  // it never acts as a bogus "end my day".
  const { effectiveDate } = await getEffectiveDate(ctx);
  unwrap(
    'timer.insert',
    await ctx.supabase
      .from('user_sessions')
      .insert({ user_id: ctx.userId, current_effective_date: effectiveDate, active_timer: timer })
      .select('id')
  );
}

export async function setActiveTimer(ctx: Ctx, input: unknown): Promise<{ active_timer: ActiveTimer }> {
  const parsed = timerSchema.safeParse(input);
  if (!parsed.success) throw badRequest('Invalid timer.');
  await writeTimer(ctx, parsed.data);
  return { active_timer: parsed.data };
}

export async function clearActiveTimer(ctx: Ctx): Promise<void> {
  await writeTimer(ctx, null);
}
