import { route } from '@/server/route';
import { getDashboard } from '@/server/dashboard';

export const dynamic = 'force-dynamic';

/** Dashboard bootstrap: last 60 days of activities + challenge + metrics. */
export const GET = route(async (ctx) => getDashboard(ctx));
