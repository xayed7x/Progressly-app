import { route, readJson } from '@/server/route';
import { saveTimezone } from '@/server/user';

export const dynamic = 'force-dynamic';

/** Stores the browser's IANA timezone (Intl.DateTimeFormat().resolvedOptions().timeZone). */
export const POST = route(async (ctx, request) => saveTimezone(ctx, await readJson(request)));
