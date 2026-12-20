import { route, readJson } from '@/server/route';
import { saveDayReview } from '@/server/metrics';

export const dynamic = 'force-dynamic';

/** End-of-day review: mood / energy / notes. Progress is recomputed server-side. */
export const POST = route(async (ctx, request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  return (await saveDayReview(ctx, id, await readJson(request))) ?? { success: true };
});
