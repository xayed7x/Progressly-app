import { NextResponse } from 'next/server';
import { requireContext } from '@/server/context';
import { readJson } from '@/server/route';
import { errorResponse } from '@/server/errors';
import { handleChatTurn, parseChatBody } from '@/server/chat/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(request: Request): Promise<Response> {
  try {
    const ctx = await requireContext();
    const message = parseChatBody(await readJson(request));
    return await handleChatTurn(ctx, message);
  } catch (error) {
    return errorResponse(error) satisfies NextResponse;
  }
}
