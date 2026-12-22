import { z } from 'zod';
import { route, readJson } from '@/server/route';
import { badRequest } from '@/server/errors';
import { CLIENT_EVENTS, trackEvent, type EventName } from '@/server/events';

export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  name: z.string(),
  props: z.object({ type: z.string().max(24).optional() }).optional(),
});

/** The browser reports only app_open and notification_opened; the rest are recorded by the server. */
export const POST = route(async (ctx, request) => {
  const parsed = bodySchema.safeParse(await readJson(request));
  if (!parsed.success || !CLIENT_EVENTS.includes(parsed.data.name as EventName)) throw badRequest('Unknown event.');
  trackEvent(ctx.supabase, parsed.data.name as EventName, parsed.data.props ?? {});
  return { success: true };
});
