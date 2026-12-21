import { route, readJson } from '@/server/route';
import { createChallenge } from '@/server/challenges';
import { refreshMetrics } from '@/server/metrics';

export const dynamic = 'force-dynamic';

/** Create a challenge. Start date and end date are computed on the server. */
export const POST = route(async (ctx, request) => {
  const challenge = await createChallenge(ctx, await readJson(request));
  // Activities already logged today count toward day 1.
  // The challenge already exists, so a metrics hiccup must not turn into a failed
  // request (the UI would keep showing "Creating..." although the data was saved).
  try {
    await refreshMetrics(ctx);
  } catch {
    console.error('[challenges] metrics refresh failed after create');
  }
  return challenge;
});
