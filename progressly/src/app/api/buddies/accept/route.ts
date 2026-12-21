import { route, readJson } from '@/server/route';
import { acceptInvite } from '@/server/buddies';

export const dynamic = 'force-dynamic';

export const POST = route(async (ctx, request) => acceptInvite(ctx, await readJson(request)));
