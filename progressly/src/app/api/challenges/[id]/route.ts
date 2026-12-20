import { route } from '@/server/route';
import { deleteChallenge } from '@/server/challenges';

export const dynamic = 'force-dynamic';

export const DELETE = route(async (ctx, _request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  await deleteChallenge(ctx, id);
  return { success: true };
});
