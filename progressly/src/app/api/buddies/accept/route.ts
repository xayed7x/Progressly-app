import { route, readJson } from '@/server/route';
import { acceptInvite, acceptCodeAndNotify } from '@/server/buddies';
import { parseInviteInput } from '@/lib/buddies';

export const dynamic = 'force-dynamic';

export const POST = route(async (ctx, request) => {
  const input = ((await readJson(request)) ?? {}) as { code?: unknown };
  const code = typeof input.code === 'string' ? parseInviteInput(input.code) : null;
  if (!code) return acceptInvite(ctx, input);
  return acceptCodeAndNotify(ctx.supabase, ctx.userId, code);
});
