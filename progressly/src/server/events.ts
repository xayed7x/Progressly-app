import 'server-only';
import { after } from 'next/server';
import type { Ctx } from './context';

export type EventName =
  | 'app_open'
  | 'setup_completed'
  | 'session_started'
  | 'session_completed'
  | 'invite_created'
  | 'invite_accepted'
  | 'push_enabled'
  | 'plan_created'
  | 'notification_opened';

/** The browser may only report these two; everything else is recorded by the server when it really happens. */
export const CLIENT_EVENTS: readonly EventName[] = ['app_open', 'notification_opened'];

/**
 * First-party product analytics. Best effort: never throws, never blocks the request, never carries notes,
 * subject names or any free text (the SQL function keeps only a few numeric / enum props).
 */
export function trackEvent(supabase: Ctx['supabase'], name: EventName, props: Record<string, unknown> = {}): void {
  const run = async () => {
    try {
      await supabase.rpc('record_event', { p_name: name, p_props: props });
    } catch {
      /* analytics must never break the app */
    }
  };
  try {
    after(run);
  } catch {
    void run(); // outside a request scope (tests)
  }
}
