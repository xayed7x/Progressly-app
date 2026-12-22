/**
 * Delivery core: applies the rules, sends to every device of one person, drops dead
 * subscriptions and writes the throttle log. All side effects are injected so it is testable.
 */
import { canNotify, type BlockReason, type PushPrefs, type PushType } from './rules';
import type { PushPayload } from './messages';

export interface PushSub {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** One person with all their devices, plus what the rules need to know about them. */
export interface UserTarget {
  userId: string;
  timeZone: string;
  prefs: PushPrefs;
  sentToday: number;
  lastRefAt: Date | null;
  subs: PushSub[];
}

export interface DispatchDeps {
  now: Date;
  /** Throw an object with `statusCode` on failure (web-push does). */
  send: (sub: PushSub, payload: PushPayload) => Promise<void>;
  /** Remove a dead subscription. */
  drop: (endpoint: string) => Promise<void>;
  /** Write the notification_log row (+ last_success_at) after a successful send. */
  record: (userId: string, type: PushType, ref: string, okEndpoints: string[]) => Promise<void>;
}

export interface DispatchResult {
  sent: number;
  dropped: number;
  /** HTTP status codes of failed sends (0 = no status, e.g. a network error). Never message content. */
  failed: number[];
  skipped: BlockReason | 'no_devices' | null;
}

/** 404/410 from the push service means the subscription is gone for good. */
export function isGoneError(err: unknown): boolean {
  const code = (err as { statusCode?: number } | null)?.statusCode;
  return code === 404 || code === 410;
}

/** /dashboard -> /dashboard?n=evening_reminder */
export function withSource(url: string, type: PushType): string {
  return `${url}${url.includes('?') ? '&' : '?'}n=${type}`;
}

export async function deliver(
  target: UserTarget,
  type: PushType,
  ref: string,
  payload: PushPayload,
  deps: DispatchDeps
): Promise<DispatchResult> {
  const verdict = canNotify({
    type,
    prefs: target.prefs,
    now: deps.now,
    timeZone: target.timeZone,
    sentToday: target.sentToday,
    lastRefAt: target.lastRefAt,
  });
  if (!verdict.ok) return { sent: 0, dropped: 0, failed: [], skipped: verdict.reason };
  if (target.subs.length === 0) return { sent: 0, dropped: 0, failed: [], skipped: 'no_devices' };

  // Taps are counted: the page reads ?n=<type> once and reports notification_opened.
  const sendPayload: PushPayload = { ...payload, url: withSource(payload.url, type) };
  const ok: string[] = [];
  let dropped = 0;
  const failed: number[] = [];
  for (const sub of target.subs) {
    try {
      await deps.send(sub, sendPayload);
      ok.push(sub.endpoint);
    } catch (err) {
      if (isGoneError(err)) {
        dropped++;
        try {
          await deps.drop(sub.endpoint);
        } catch {
          /* cleanup is best effort; the next 404/410 retries it */
        }
      } else {
        failed.push((err as { statusCode?: number } | null)?.statusCode ?? 0);
      }
      // Any other failure (network, 5xx): keep the subscription, try again next time.
    }
  }
  if (ok.length > 0) await deps.record(target.userId, type, ref, ok);
  return { sent: ok.length, dropped, failed, skipped: null };
}

/** Raw rows from the push_targets() SQL function -> one UserTarget per person. */
export interface TargetRow {
  uid: string;
  ep: string;
  p256dh_key: string;
  auth_key: string;
  tz: string | null;
  enabled: boolean | null;
  buddy_live: boolean | null;
  buddy_joined: boolean | null;
  evening_reminder: boolean | null;
  forgotten_timer: boolean | null;
  weekly_result?: boolean | null;
  morning_plan?: boolean | null;
  morning_time?: string | null;
  evening_time: string | null;
  sent_today: number | null;
  last_ref_at: string | null;
}

export function groupTargets(rows: TargetRow[], defaults: PushPrefs): UserTarget[] {
  const byUser = new Map<string, UserTarget>();
  for (const r of rows) {
    let t = byUser.get(r.uid);
    if (!t) {
      t = {
        userId: r.uid,
        timeZone: r.tz || 'UTC',
        prefs: {
          enabled: r.enabled ?? defaults.enabled,
          buddy_live: r.buddy_live ?? defaults.buddy_live,
          buddy_joined: r.buddy_joined ?? defaults.buddy_joined,
          evening_reminder: r.evening_reminder ?? defaults.evening_reminder,
          forgotten_timer: r.forgotten_timer ?? defaults.forgotten_timer,
          weekly_result: r.weekly_result ?? defaults.weekly_result,
          morning_plan: r.morning_plan ?? defaults.morning_plan,
          morning_time: (r.morning_time ?? defaults.morning_time).slice(0, 5),
          evening_time: (r.evening_time ?? defaults.evening_time).slice(0, 5),
        },
        sentToday: r.sent_today ?? 0,
        lastRefAt: r.last_ref_at ? new Date(r.last_ref_at) : null,
        subs: [],
      };
      byUser.set(r.uid, t);
    }
    t.subs.push({ endpoint: r.ep, p256dh: r.p256dh_key, auth: r.auth_key });
  }
  return Array.from(byUser.values());
}
