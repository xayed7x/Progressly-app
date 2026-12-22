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

const WORKER_URL = '/sw-custom.js';
const SUB_MARK = 'progressly_push_sub'; // `${worker}|${vapid key}` the current subscription was made with
const WORKER_VERSION = 'sw-custom-v2';

function scriptOf(reg: ServiceWorkerRegistration): string {
  return (reg.active ?? reg.waiting ?? reg.installing)?.scriptURL ?? '';
}

function isOurWorker(url: string): boolean {
  try {
    return new URL(url).pathname === WORKER_URL;
  } catch {
    return false;
  }
}

function markFor(key: string): string {
  return `${WORKER_VERSION}|${key}`;
}

function readMark(): string | null {
  try {
    return localStorage.getItem(SUB_MARK);
  } catch {
    return null;
  }
}

function writeMark(value: string | null): void {
  try {
    if (value) localStorage.setItem(SUB_MARK, value);
    else localStorage.removeItem(SUB_MARK);
  } catch {
    /* private mode */
  }
}

function waitActive(reg: ServiceWorkerRegistration): Promise<ServiceWorkerRegistration> {
  const worker = reg.active ?? reg.waiting ?? reg.installing;
  if (!worker) return navigator.serviceWorker.ready;
  if (worker.state === 'activated') return Promise.resolve(reg);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('The notification worker did not start.')), 15000);
    worker.addEventListener('statechange', () => {
      if (worker.state === 'activated') {
        clearTimeout(timer);
        resolve(reg);
      } else if (worker.state === 'redundant') {
        clearTimeout(timer);
        reject(new Error('The notification worker failed to install.'));
      }
    });
  });
}

export interface WorkerResult {
  registration: ServiceWorkerRegistration;
  /** True when an old/foreign worker was removed (its push subscription died with it). */
  replaced: boolean;
  /** Endpoints of subscriptions that belonged to removed workers. */
  oldEndpoints: string[];
}

/** Make /sw-custom.js the one active worker: drop every other registration, register, update, wait for active. */
export async function ensureWorker(): Promise<WorkerResult> {
  let replaced = false;
  const oldEndpoints: string[] = [];
  for (const reg of await navigator.serviceWorker.getRegistrations()) {
    const url = scriptOf(reg);
    if (url && isOurWorker(url)) continue;
    replaced = true;
    try {
      const sub = await reg.pushManager.getSubscription();
      if (sub) oldEndpoints.push(sub.endpoint);
    } catch {
      /* ignore */
    }
    await reg.unregister().catch(() => undefined);
  }
  const reg = await navigator.serviceWorker.register(WORKER_URL, { scope: '/', updateViaCache: 'none' });
  await reg.update().catch(() => undefined);
  return { registration: await waitActive(reg), replaced, oldEndpoints };
}

async function registration(): Promise<ServiceWorkerRegistration> {
  return (await ensureWorker()).registration;
}

async function saveSubscription(sub: PushSubscription): Promise<void> {
  const json = sub.toJSON();
  await apiFetch('/api/push/subscribe', {
    method: 'POST',
    body: JSON.stringify({ endpoint: json.endpoint, keys: json.keys, user_agent: navigator.userAgent.slice(0, 500) }),
  });
}

function sameKey(sub: PushSubscription, key: string): boolean {
  const have = sub.options?.applicationServerKey;
  if (!have) return false;
  const a = new Uint8Array(have);
  const b = urlBase64ToUint8Array(key);
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

async function subscribeFresh(reg: ServiceWorkerRegistration, key: string): Promise<PushSubscription> {
  const sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(key) as unknown as BufferSource,
  });
  writeMark(markFor(key));
  return sub;
}

/**
 * Run on every app start: make sure the right worker is active and that this device's push subscription
 * belongs to it (same worker version and VAPID key). Stale ones are replaced and the server is updated.
 */
export async function syncPush(): Promise<void> {
  const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!('serviceWorker' in navigator)) return;
  const { registration: reg, replaced, oldEndpoints } = await ensureWorker();
  if (!key || !('PushManager' in window) || Notification.permission !== 'granted') return;

  let sub = await reg.pushManager.getSubscription();
  const stale = !!sub && (!sameKey(sub, key) || readMark() !== markFor(key));
  if (!stale && !(replaced && !sub)) {
    // Also covers "no subscription and nothing replaced": nothing to repair.
    if (sub && readMark() === null) writeMark(markFor(key));
    return;
  }
  const dead = new Set(oldEndpoints);
  if (sub) {
    dead.add(sub.endpoint);
    await sub.unsubscribe().catch(() => undefined);
  }
  sub = await subscribeFresh(reg, key);
  dead.delete(sub.endpoint);
  await saveSubscription(sub);
  for (const endpoint of dead) {
    await apiFetch('/api/push/subscribe', { method: 'DELETE', body: JSON.stringify({ endpoint }) }).catch(() => undefined);
  }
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
  let sub = await reg.pushManager.getSubscription();
  if (sub && (!sameKey(sub, key) || readMark() !== markFor(key))) {
    await sub.unsubscribe().catch(() => undefined);
    sub = null;
  }
  sub ??= await subscribeFresh(reg, key);
  await saveSubscription(sub);
  await apiFetch('/api/push/prefs', { method: 'PUT', body: JSON.stringify({ enabled: true }) });
}

export interface PushDiagnostics {
  permission: string;
  workerUrl: string;
  hasSubscription: boolean;
}

export async function getDiagnostics(): Promise<PushDiagnostics> {
  const permission = 'Notification' in window ? Notification.permission : 'unsupported';
  let workerUrl = 'none';
  let hasSubscription = false;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (reg) {
      workerUrl = scriptOf(reg) || 'none';
      hasSubscription = !!(await reg.pushManager.getSubscription());
    }
  } catch {
    /* leave defaults */
  }
  return { permission, workerUrl, hasSubscription };
}

/** Straight from the page, no server: tells a phone/OS problem apart from a server problem. */
export async function showLocalTest(): Promise<void> {
  const reg = await registration();
  await reg.showNotification('Progressly local test', {
    body: 'If you can read this, the phone can show notifications.',
    icon: '/web-app-manifest-192x192.png',
    tag: 'local-test',
  });
}

export async function disablePush(): Promise<void> {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await apiFetch('/api/push/subscribe', { method: 'DELETE', body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => undefined);
    await sub.unsubscribe().catch(() => undefined);
  }
  writeMark(null);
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
