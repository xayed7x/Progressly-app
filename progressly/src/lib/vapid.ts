/** Web Push "subject": the site URL (a URL is a valid VAPID subject, so no contact email is needed). */
export const DEFAULT_SITE_URL = 'https://progressly-app.vercel.app';

export function vapidSubject(env: Record<string, string | undefined> = process.env): string {
  const v = env.NEXT_PUBLIC_SITE_URL?.trim();
  return v && /^https:\/\//.test(v) ? v : DEFAULT_SITE_URL;
}
