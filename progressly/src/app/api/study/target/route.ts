import { route, readJson } from '@/server/route';
import { setDayTarget } from '@/server/study';

export const dynamic = 'force-dynamic';

export const PUT = route(async (ctx, request) => setDayTarget(ctx, await readJson(request)));
