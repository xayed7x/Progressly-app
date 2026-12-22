'use client';

/** Client side of the first-party analytics: only app_open and notification_opened are sent from the browser. */
function post(name: 'app_open' | 'notification_opened', props?: { type: string }) {
  void fetch('/api/events', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, props }),
    keepalive: true,
  }).catch(() => {});
}

/** Once per browser tab session, and once for a tapped notification (?n=<type> is read, then removed from the URL). */
export function trackAppOpen(): void {
  try {
    if (sessionStorage.getItem('progressly_open_sent')) return;
    sessionStorage.setItem('progressly_open_sent', '1');
  } catch {
    /* private mode: count it anyway */
  }
  post('app_open');
}

export function trackNotificationTap(): void {
  try {
    const url = new URL(window.location.href);
    const type = url.searchParams.get('n');
    if (!type) return;
    url.searchParams.delete('n');
    window.history.replaceState(null, '', url.pathname + (url.search || '') + url.hash);
    if (/^[a-z_]{1,24}$/.test(type)) post('notification_opened', { type });
  } catch {
    /* ignore */
  }
}
