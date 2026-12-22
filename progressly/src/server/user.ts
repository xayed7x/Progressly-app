import 'server-only';
import { z } from 'zod';
import type { Ctx } from './context';
import { badRequest, unwrap } from './errors';
import { isValidTimeZone } from '@/lib/time';

const timezoneSchema = z.object({ timezone: z.string() });

/** Stores the user's IANA timezone (from Intl.DateTimeFormat().resolvedOptions().timeZone). */
export async function saveTimezone(ctx: Ctx, input: unknown): Promise<{ timezone: string }> {
  const parsed = timezoneSchema.safeParse(input);
  if (!parsed.success || !isValidTimeZone(parsed.data.timezone)) {
    throw badRequest('Invalid timezone.');
  }
  const timezone = parsed.data.timezone;
  unwrap(
    'user.timezone',
    await ctx.supabase
      .from('user_settings')
      .upsert(
        { user_id: ctx.userId, timezone, updated_at: ctx.now.toISOString() },
        { onConflict: 'user_id' }
      )
      .select('timezone')
      .single()
  );
  return { timezone };
}

const dayStartSchema = z.object({ hour: z.number().int().min(0).max(12) });

/** "New day starts at": local hour (0-12) at which the study day rolls over. */
export async function saveDayStartHour(ctx: Ctx, input: unknown): Promise<{ hour: number }> {
  const parsed = dayStartSchema.safeParse(input);
  if (!parsed.success) throw badRequest('Pick an hour between 00:00 and 12:00.');
  const res = await ctx.supabase
    .from('user_settings')
    .upsert(
      { user_id: ctx.userId, timezone: ctx.timeZone, day_start_hour: parsed.data.hour, updated_at: ctx.now.toISOString() },
      { onConflict: 'user_id' }
    )
    .select('day_start_hour')
    .single();
  if (res.error && ['42703', 'PGRST204'].includes(res.error.code ?? '')) {
    throw badRequest('This setting needs a database update first. Please try again later.');
  }
  unwrap('user.dayStart', res);
  return { hour: parsed.data.hour };
}
