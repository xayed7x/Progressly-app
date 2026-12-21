import { route, readJson } from '@/server/route';
import { getPrefs, updatePrefs } from '@/server/push';

export const dynamic = 'force-dynamic';

export const GET = route(async (ctx) => getPrefs(ctx));
export const PUT = route(async (ctx, request) => updatePrefs(ctx, await readJson(request)));
