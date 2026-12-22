import { route } from '@/server/route';
import { planMyDay } from '@/server/plan';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export const POST = route(async (ctx) => planMyDay(ctx));
