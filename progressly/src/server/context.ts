import 'server-only';
import { cookies } from 'next/headers';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { safeTimeZone, isValidTimeZone } from '@/lib/time';
import { ApiError, unauthorized } from './errors';

export { TIMEZONE_COOKIE_NAME as TIMEZONE_COOKIE } from '@/lib/time/constants';
import { TIMEZONE_COOKIE_NAME } from '@/lib/time/constants';

/** Everything a server function needs: who is asking, in what timezone, and when. */
export interface Ctx {
  /** Carries the user's session -> Row Level Security applies to every query. */
  supabase: SupabaseClient;
  userId: string;
  /** IANA timezone of the user (never the server's). */
  timeZone: string;
  /** Injected clock (tests pass a fixed instant). */
  now: Date;
}

/**
 * Resolves the signed-in user. Returns null when signed out.
 * Timezone precedence: browser cookie (freshest) -> stored user_settings -> UTC.
 */
export async function getContext(): Promise<Ctx | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const cookieStore = await cookies();
  const cookieTz = cookieStore.get(TIMEZONE_COOKIE_NAME)?.value;
  let timeZone: string | null = isValidTimeZone(cookieTz) ? cookieTz : null;

  if (!timeZone) {
    const { data } = await supabase
      .from('user_settings')
      .select('timezone')
      .eq('user_id', user.id)
      .maybeSingle();
    timeZone = safeTimeZone(data?.timezone);
  }

  return { supabase, userId: user.id, timeZone, now: new Date() };
}

export async function requireContext(): Promise<Ctx> {
  const ctx = await getContext();
  if (!ctx) throw unauthorized();
  return ctx;
}

export { ApiError };
