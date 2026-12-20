import { route, readJson } from '@/server/route';
import { createChallenge } from '@/server/challenges';
import { refreshMetrics } from '@/server/metrics';

export const dynamic = 'force-dynamic';

/** Create a challenge. Start date and end date are computed on the server. */
export const POST = route(async (ctx, request) => {
  const challenge = await createChallenge(ctx, await readJson(request));
  // Activities already logged today count toward day 1.
  await refreshMetrics(ctx);
  return challenge;
});
