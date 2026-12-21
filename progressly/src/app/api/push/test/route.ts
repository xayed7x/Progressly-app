import { route } from '@/server/route';
import { sendTest } from '@/server/push';

export const dynamic = 'force-dynamic';

export const POST = route(async (ctx) => sendTest(ctx));
