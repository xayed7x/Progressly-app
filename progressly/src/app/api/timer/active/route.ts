import { after } from 'next/server';
import { route, readJson } from '@/server/route';
import { notifyBuddiesStarted } from '@/server/push';
import { trackEvent } from '@/server/events';
import { getActiveTimer, startActiveTimer, clearActiveTimer } from '@/server/session';

export const dynamic = 'force-dynamic';

export const GET = route(async (ctx) => getActiveTimer(ctx));
export const POST = route(async (ctx, request) => {
  const before = await getActiveTimer(ctx);
  const res = await startActiveTimer(ctx, await readJson(request));
  // Tell buddies only when a NEW timer starts (the app re-syncs a running one, which must not re-notify).
  if (!res.conflict && before.active_timer?.start_time !== res.active_timer.start_time) {
    const subject = res.active_timer.category_name;
    trackEvent(ctx.supabase, 'session_started');
    try {
      after(() => notifyBuddiesStarted(ctx, subject));
    } catch {
      void notifyBuddiesStarted(ctx, subject);
    }
  }
  return res;
});
export const DELETE = route(async (ctx) => {
  await clearActiveTimer(ctx);
  return { success: true };
});
