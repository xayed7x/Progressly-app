'use client';

import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseEnv } from './env';

let browserClient: SupabaseClient | undefined;

/**
 * Browser Supabase client. Used for AUTHENTICATION ONLY (sign in / sign out /
 * session state). It must never query tables: all data goes through the
 * server (route handlers / server actions) so RLS and validation apply.
 */
export function getSupabaseBrowserClient(): SupabaseClient {
  if (!browserClient) {
    const { url, anonKey } = getSupabaseEnv();
    browserClient = createBrowserClient(url, anonKey);
  }
  return browserClient;
}
