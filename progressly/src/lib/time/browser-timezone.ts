'use client';

import { TIMEZONE_COOKIE_NAME } from './constants';

const STORED_KEY = 'progressly_tz_saved';

/** The browser's IANA timezone, e.g. "Asia/Dhaka". */
export function getBrowserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/**
 * Makes the server aware of the user's timezone:
 *  - a cookie, sent with every request, so "today" is right from the first call;
 *  - a one-time (per change) POST so it is stored in the user's settings.
 * Safe to call often.
 */
export function syncBrowserTimezone({ persist = false }: { persist?: boolean } = {}): string {
  const tz = getBrowserTimeZone();
  if (typeof document === 'undefined') return tz;

  if (!document.cookie.split('; ').some((c) => c === `${TIMEZONE_COOKIE_NAME}=${encodeURIComponent(tz)}`)) {
    document.cookie = `${TIMEZONE_COOKIE_NAME}=${encodeURIComponent(tz)}; path=/; max-age=31536000; samesite=lax`;
  }

  if (persist && localStorage.getItem(STORED_KEY) !== tz) {
    fetch('/api/user/timezone', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ timezone: tz }),
    })
      .then((res) => {
        if (res.ok) localStorage.setItem(STORED_KEY, tz);
      })
      .catch(() => undefined);
  }
  return tz;
}
