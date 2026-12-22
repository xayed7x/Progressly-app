import { route } from '@/server/route';
import { stopActiveTimer } from '@/server/session';

export const dynamic = 'force-dynamic';

/** Stops the running timer and saves the session (server-side, so two devices cannot double-save). */
export const POST = route(async (ctx) => stopActiveTimer(ctx));
