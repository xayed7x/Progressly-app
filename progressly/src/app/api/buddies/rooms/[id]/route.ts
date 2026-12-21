import { route } from '@/server/route';
import { leaveRoom } from '@/server/buddies';

export const dynamic = 'force-dynamic';

/** DELETE = leave the room. */
export const DELETE = route(async (ctx, _request, { params }: { params: Promise<{ id: string }> }) => {
  await leaveRoom(ctx, (await params).id);
  return { success: true };
});
