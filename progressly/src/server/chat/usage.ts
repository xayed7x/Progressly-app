import 'server-only';
import type { Ctx } from '../context';
import { ApiError } from '../errors';
import { CHAT_DAILY_LIMIT } from '@/lib/chat/limits';

export interface QuotaResult {
  allowed: boolean;
  used: number;
  limit: number;
}

/**
 * Atomically takes one message from today's quota (the user's local day).
 * The limit and the date live inside the SQL function consume_chat_message(), which
 * takes no arguments - so the client can neither raise the limit nor reset the count.
 * Quota is spent BEFORE calling the model and never refunded (a refund function would
 * be abusable); a failed model call costs the user one message at worst.
 */
export async function consumeChatMessage(ctx: Ctx): Promise<QuotaResult> {
  const { data, error } = await ctx.supabase.rpc('consume_chat_message');
  if (error) {
    // Only the SQLSTATE is logged - never message text.
    console.error('[chat] quota rpc failed', { code: error.code ?? 'unknown' });
    throw new ApiError(500, 'Something went wrong. Please try again.', 'quota_error');
  }
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row.allowed !== 'boolean') {
    console.error('[chat] quota rpc returned an unexpected shape');
    throw new ApiError(500, 'Something went wrong. Please try again.', 'quota_error');
  }
  return { allowed: row.allowed, used: Number(row.used ?? 0), limit: CHAT_DAILY_LIMIT };
}
