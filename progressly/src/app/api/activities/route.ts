import { route, readJson } from '@/server/route';
import { badRequest } from '@/server/errors';
import { createActivity, listActivitiesForDate } from '@/server/activities';
import { isValidDateStr } from '@/lib/time';

export const dynamic = 'force-dynamic';

/** GET /api/activities?date=YYYY-MM-DD  -> that effective day's activities. */
export const GET = route(async (ctx, request) => {
  const date = new URL(request.url).searchParams.get('date');
  if (!date || !isValidDateStr(date)) throw badRequest('Provide ?date=YYYY-MM-DD.');
  return listActivitiesForDate(ctx, date);
});

export const POST = route(async (ctx, request) => createActivity(ctx, await readJson(request)));
