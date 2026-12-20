/**
 * Public Supabase settings. These two values are safe to ship to the browser
 * (the anon key is gated by Row Level Security). The service-role key is
 * deliberately NOT used anywhere in this app.
 */
export function getSupabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error(
      'Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY environment variable.'
    );
  }
  return { url, anonKey };
}
