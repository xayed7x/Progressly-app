import { route } from '@/server/route';
import { getChallengeById } from '@/server/challenges';
import { getPatterns } from '@/server/patterns';
import { notFound } from '@/server/errors';

export const dynamic = 'force-dynamic';

export const GET = route(async (ctx, _request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  if (!(await getChallengeById(ctx, id))) throw notFound('Challenge not found.');
  return getPatterns(ctx, id);
});
