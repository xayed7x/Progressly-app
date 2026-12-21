import { route, readJson } from '@/server/route';
import { createInvite } from '@/server/buddies';

export const dynamic = 'force-dynamic';

export const POST = route(async (ctx, request) => {
  const body = await readJson(request).catch(() => ({}));
  return createInvite(ctx, body);
});
