import { route } from '@/server/route';
import { getWeeklyRanking } from '@/server/buddies';

export const dynamic = 'force-dynamic';

export const GET = route(async (ctx) => getWeeklyRanking(ctx));
