import { route, readJson } from '@/server/route';
import { updateActivity, deleteActivity } from '@/server/activities';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

export const PUT = route(async (ctx, request, { params }: Params) => {
  const { id } = await params;
  return updateActivity(ctx, Number(id), await readJson(request));
});

export const DELETE = route(async (ctx, _request, { params }: Params) => {
  const { id } = await params;
  await deleteActivity(ctx, Number(id));
  return { success: true };
});
