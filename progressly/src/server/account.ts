import 'server-only';
import { z } from 'zod';
import type { Ctx } from './context';
import { ApiError, badRequest } from './errors';
import { fetchAllRows } from './db';
import { isMissingStudySchema } from './study-errors';

const deleteSchema = z.object({ confirm: z.literal('DELETE') });

/** Deletes the caller's whole account (data + login) through the SECURITY DEFINER function of migration 011. */
export async function deleteMyAccount(ctx: Ctx, input: unknown): Promise<{ success: true }> {
  if (!deleteSchema.safeParse(input).success) throw badRequest('Type DELETE to confirm.');
  const { error } = await ctx.supabase.rpc('delete_my_account');
  if (error) {
    console.error('[account] delete failed', { code: error.code ?? 'unknown' });
    if (isMissingStudySchema(error)) {
      throw new ApiError(503, 'Account deletion is not available yet. Please try again later.', 'delete_unavailable');
    }
    throw new ApiError(500, 'Could not delete your account. Please try again.', 'delete_failed');
  }
  // The login is gone; drop the local session too.
  await ctx.supabase.auth.signOut({ scope: 'local' }).catch(() => {});
  return { success: true };
}

/** [table, column that holds the caller's id]. Missing tables (older databases) are skipped. */
const EXPORT_TABLES: [string, string, string?][] = [
  ['study_profiles', 'user_id'],
  ['study_day_targets', 'user_id'],
  ['user_settings', 'user_id'],
  ['category', 'user_id', 'id'],
  ['loggedactivity', 'user_id', 'id'],
  ['challenges', 'user_id'],
  ['user_sessions', 'user_id'],
  ['notification_prefs', 'user_id'],
  ['conversations', 'user_id', 'id'],
  ['messages', 'user_id', 'id'],
  ['app_events', 'user_id', 'id'],
];

/** Everything the app stores about the caller, as one JSON object ("Download my data"). */
export async function exportMyData(ctx: Ctx): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {
    exported_at: ctx.now.toISOString(),
    user_id: ctx.userId,
  };
  for (const [table, column, order] of EXPORT_TABLES) {
    try {
      out[table] = await fetchAllRows<Record<string, unknown>>(`export.${table}`, (a, b) =>
        order
          ? ctx.supabase.from(table).select('*').eq(column, ctx.userId).order(order).range(a, b)
          : ctx.supabase.from(table).select('*').eq(column, ctx.userId).range(a, b)
      );
    } catch {
      out[table] = []; // table not there (or not readable): nothing to export
    }
  }
  // Sprint metrics live under the person's challenges.
  const challenges = (out.challenges as { id: string }[]) ?? [];
  if (challenges.length > 0) {
    try {
      out.daily_challenge_metrics = await fetchAllRows<Record<string, unknown>>('export.metrics', (a, b) =>
        ctx.supabase.from('daily_challenge_metrics').select('*').in('challenge_id', challenges.map((c) => c.id)).range(a, b)
      );
    } catch {
      out.daily_challenge_metrics = [];
    }
  }
  // Buddies: only names, never their numbers or ids.
  try {
    const res = await ctx.supabase.rpc('get_buddy_summaries', { p_date: ctx.now.toISOString().slice(0, 10) });
    out.buddies = ((res.data ?? []) as { display_name?: string }[]).map((b) => ({ display_name: b.display_name ?? 'Buddy' }));
  } catch {
    out.buddies = [];
  }
  return out;
}
