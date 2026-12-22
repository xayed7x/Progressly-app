import { route, readJson } from '@/server/route';
import { saveDayStartHour } from '@/server/user';

export const dynamic = 'force-dynamic';

/** Saves "New day starts at" (local hour 0-12). */
export const POST = route(async (ctx, request) => saveDayStartHour(ctx, await readJson(request)));
