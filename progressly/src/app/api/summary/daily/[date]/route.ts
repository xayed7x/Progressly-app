import { route } from '@/server/route';
import { getDailySummary } from '@/server/summary';

export const dynamic = 'force-dynamic';

export const GET = route(async (ctx, _request, { params }: { params: Promise<{ date: string }> }) => {
  const { date } = await params;
  return getDailySummary(ctx, date);
});
