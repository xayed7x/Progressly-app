import { route, readJson } from '@/server/route';
import { quickSetup } from '@/server/study';

export const dynamic = 'force-dynamic';

export const POST = route(async (ctx, request) => quickSetup(ctx, await readJson(request)));
