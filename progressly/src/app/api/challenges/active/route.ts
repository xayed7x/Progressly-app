import { route } from '@/server/route';
import { getActiveChallenge } from '@/server/challenges';

export const dynamic = 'force-dynamic';

/** The active challenge (auto-completed if its time is up) or null. */
export const GET = route(async (ctx) => ({ challenge: await getActiveChallenge(ctx) }));
