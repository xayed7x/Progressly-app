import { route, readJson } from '@/server/route';
import { saveWeekStartDay } from '@/server/user';

export const dynamic = 'force-dynamic';

/** Saves "Week starts on" (0 = Sunday ... 6 = Saturday) for the weekly ranking and analytics. */
export const POST = route(async (ctx, request) => saveWeekStartDay(ctx, await readJson(request)));
