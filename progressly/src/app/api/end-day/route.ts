import { route, readJson } from '@/server/route';
import { endDay } from '@/server/session';

export const dynamic = 'force-dynamic';

export const POST = route(async (ctx, request) => endDay(ctx, await readJson(request)));
