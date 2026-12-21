import { route } from '@/server/route';
import { getBuddies } from '@/server/buddies';

export const dynamic = 'force-dynamic';

export const GET = route(async (ctx) => getBuddies(ctx));
