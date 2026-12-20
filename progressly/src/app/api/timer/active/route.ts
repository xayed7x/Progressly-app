import { route, readJson } from '@/server/route';
import { getActiveTimer, setActiveTimer, clearActiveTimer } from '@/server/session';

export const dynamic = 'force-dynamic';

export const GET = route(async (ctx) => getActiveTimer(ctx));
export const POST = route(async (ctx, request) => setActiveTimer(ctx, await readJson(request)));
export const DELETE = route(async (ctx) => {
  await clearActiveTimer(ctx);
  return { success: true };
});
