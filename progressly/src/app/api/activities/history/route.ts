import { route } from '@/server/route';
import { listActivityHistory } from '@/server/activities';

export const dynamic = 'force-dynamic';

/** GET /api/activities/history?cursor=&limit= -> newest days first, keyset-paginated. */
export const GET = route(async (ctx, request) => {
  const params = new URL(request.url).searchParams;
  const limit = params.get('limit');
  return listActivityHistory(ctx, {
    cursor: params.get('cursor'),
    limit: limit ? Number(limit) : undefined,
  });
});
