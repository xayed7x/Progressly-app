'use client';

import { apiFetch } from '@/lib/fetcher';

export type PushState =
  | 'unsupported' // browser cannot do web push
  | 'ios-install' // iPhone/iPad: only works once added to the Home Screen
  | 'denied' // the user blocked notifications in the browser
  | 'off' // can be turned on (permission not asked yet, or granted but no subscription)
  | 'on'; // this device is subscribed

export function isIosNotInstalled(userAgent: string, standalone: boolean): boolean {
  return /iPhone|iPad|iPod/i.test(userAgent) && !standalone;
}

export function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(padded);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

function isStandalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

async function registration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration();
  if (existing) return navigator.serviceWorker.ready;
  await navigator.serviceWorker.register('/sw-custom.js');
  return navigator.serviceWorker.ready;
}

export async function getPushState(): Promise<PushState> {
  if (typeof window === 'undefined') return 'unsupported';
  if (isIosNotInstalled(navigator.userAgent, isStandalone())) return 'ios-install';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  if (!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (sub && Notification.permission === 'granted') return 'on';
  } catch {
    /* fall through */
  }
  return 'off';
}

/** Browser prompt -> subscribe -> save on the server. Throws a user-safe message on failure. */
export async function enablePush(): Promise<void> {
  const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!key) throw new Error('Notifications are not set up yet.');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Notifications are blocked. Allow them in your browser settings.');
  const reg = await registration();
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(key) as unknown as BufferSource,
    }));
  const json = sub.toJSON();
  await apiFetch('/api/push/subscribe', {
    method: 'POST',
    body: JSON.stringify({ endpoint: json.endpoint, keys: json.keys, user_agent: navigator.userAgent.slice(0, 500) }),
  });
  await apiFetch('/api/push/prefs', { method: 'PUT', body: JSON.stringify({ enabled: true }) });
}

export async function disablePush(): Promise<void> {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await apiFetch('/api/push/subscribe', { method: 'DELETE', body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => undefined);
    await sub.unsubscribe().catch(() => undefined);
  }
  await apiFetch('/api/push/prefs', { method: 'PUT', body: JSON.stringify({ enabled: false }) });
}

// ---- when to ask -----------------------------------------------------------------------------
export const PUSH_ASK_EVENT = 'progressly:ask-push';
const ASKED_KEY = 'progressly_push_asked';
const RETRY_AFTER_MS = 14 * 24 * 3600 * 1000;

/** Never on first load: only after a finished session or a shared invite, and not again soon after "Not now". */
export function shouldOfferPush(state: PushState, askedAt: number | null, now: number): boolean {
  if (state === 'on' || state === 'unsupported' || state === 'denied') return false;
  return askedAt === null || now - askedAt > RETRY_AFTER_MS;
}

export function readAskedAt(): number | null {
  try {
    const v = Number(localStorage.getItem(ASKED_KEY));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}

export function markAsked(): void {
  try {
    localStorage.setItem(ASKED_KEY, String(Date.now()));
  } catch {
    /* private mode */
  }
}

/** Fire from anywhere ("first session done", "invite shared"); the Home page shows the card. */
export function requestPushOffer(): void {
  window.dispatchEvent(new Event(PUSH_ASK_EVENT));
}
