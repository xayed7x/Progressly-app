import { route, readJson } from '@/server/route';
import { createRoom } from '@/server/buddies';

export const dynamic = 'force-dynamic';

export const POST = route(async (ctx, request) => createRoom(ctx, await readJson(request)));
