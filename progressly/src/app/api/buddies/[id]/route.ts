import { route } from '@/server/route';
import { removeBuddy } from '@/server/buddies';

export const dynamic = 'force-dynamic';

export const DELETE = route(async (ctx, _request, { params }: { params: Promise<{ id: string }> }) => {
  await removeBuddy(ctx, (await params).id);
  return { success: true };
});
