import 'server-only';
import { z } from 'zod';
import type { Ctx } from './context';
import { badRequest, unwrap } from './errors';
import { isValidTimeZone } from '@/lib/time';

/** A user has completed onboarding once they have saved at least one goal. */
export async function hasCompletedOnboarding(ctx: Ctx): Promise<boolean> {
  const goals = unwrap(
    'onboarding.goals',
    await ctx.supabase.from('goal').select('id').eq('user_id', ctx.userId).limit(1)
  );
  return (goals?.length ?? 0) > 0;
}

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
