import { describe, expect, it, vi } from 'vitest';
import {
  BUDDY_LIVE_COOLDOWN_MS,
  DEFAULT_PREFS,
  MAX_PER_DAY,
  canNotify,
  isQuietHours,
  shouldSendEvening,
  shouldSendForgotten,
} from '@/lib/push/rules';
import { deliver, groupTargets, isGoneError, type DispatchDeps, type UserTarget } from '@/lib/push/dispatch';
import { planCron, type CronRow } from '@/lib/push/cron';
import { buddyLiveMessage, eveningMessage, forgottenTimerMessage } from '@/lib/push/messages';
import { shouldOfferPush, isIosNotInstalled } from '@/lib/push/client';

const DHAKA = 'Asia/Dhaka'; // UTC+6, no DST
/** A moment given as Dhaka wall-clock time. */
const dhaka = (iso: string) => new Date(`${iso}+06:00`);

const base = {
  type: 'buddy_live' as const,
  prefs: DEFAULT_PREFS,
  timeZone: DHAKA,
  sentToday: 0,
};

describe('quiet hours (Asia/Dhaka)', () => {
  it('blocks 23:00 to 06:59 and allows the rest', () => {
    expect(isQuietHours(dhaka('2026-12-20T22:59:00'), DHAKA)).toBe(false);
    expect(isQuietHours(dhaka('2026-12-20T23:00:00'), DHAKA)).toBe(true);
    expect(isQuietHours(dhaka('2026-12-21T03:30:00'), DHAKA)).toBe(true);
    expect(isQuietHours(dhaka('2026-12-21T06:59:00'), DHAKA)).toBe(true);
    expect(isQuietHours(dhaka('2026-12-21T07:00:00'), DHAKA)).toBe(false);
  });

  it('uses the RECEIVER\'s timezone, not the server clock', () => {
    // 20:00 UTC = 02:00 in Dhaka (quiet) but 15:00 in New York (fine).
    const now = new Date('2026-12-20T20:00:00Z');
    expect(canNotify({ ...base, now, timeZone: DHAKA })).toEqual({ ok: false, reason: 'quiet_hours' });
    expect(canNotify({ ...base, now, timeZone: 'America/New_York' })).toEqual({ ok: true });
  });
});

describe('throttling', () => {
  const noon = dhaka('2026-12-20T12:00:00');

  it('allows at most 3 per user per day', () => {
    for (let n = 0; n < MAX_PER_DAY; n++) expect(canNotify({ ...base, now: noon, sentToday: n }).ok).toBe(true);
    expect(canNotify({ ...base, now: noon, sentToday: MAX_PER_DAY })).toEqual({ ok: false, reason: 'daily_cap' });
  });

  it('sends "buddy started" at most once per buddy per 3 hours', () => {
    const justNow = new Date(noon.getTime() - 60_000);
    const twoHours = new Date(noon.getTime() - 2 * 3600_000);
    const overThree = new Date(noon.getTime() - BUDDY_LIVE_COOLDOWN_MS - 1000);
    expect(canNotify({ ...base, now: noon, lastRefAt: justNow })).toEqual({ ok: false, reason: 'cooldown' });
    expect(canNotify({ ...base, now: noon, lastRefAt: twoHours })).toEqual({ ok: false, reason: 'cooldown' });
    expect(canNotify({ ...base, now: noon, lastRefAt: overThree })).toEqual({ ok: true });
    expect(canNotify({ ...base, now: noon, lastRefAt: null })).toEqual({ ok: true });
  });

  it('the cooldown only applies to buddy_live', () => {
    const justNow = new Date(noon.getTime() - 60_000);
    expect(canNotify({ ...base, type: 'buddy_joined', now: noon, lastRefAt: justNow }).ok).toBe(true);
  });

  it('respects the master switch and per-type switches', () => {
    expect(canNotify({ ...base, now: noon, prefs: { ...DEFAULT_PREFS, enabled: false } })).toEqual({ ok: false, reason: 'disabled' });
    expect(canNotify({ ...base, now: noon, prefs: { ...DEFAULT_PREFS, buddy_live: false } })).toEqual({ ok: false, reason: 'type_off' });
  });
});

describe('evening reminder', () => {
  const at = (hhmm: string) => dhaka(`2026-12-20T${hhmm}:00`);
  const args = { timeZone: DHAKA, eveningTime: '19:00' };

  it('fires only below 50% of today\'s target', () => {
    expect(shouldSendEvening({ ...args, now: at('19:05'), studiedMinutes: 130, targetMinutes: 600 })).toBe(true); // 22%
    expect(shouldSendEvening({ ...args, now: at('19:05'), studiedMinutes: 299, targetMinutes: 600 })).toBe(true);
    expect(shouldSendEvening({ ...args, now: at('19:05'), studiedMinutes: 300, targetMinutes: 600 })).toBe(false); // exactly 50%
    expect(shouldSendEvening({ ...args, now: at('19:05'), studiedMinutes: 500, targetMinutes: 600 })).toBe(false);
  });

  it('has nothing to say without a target', () => {
    expect(shouldSendEvening({ ...args, now: at('19:05'), studiedMinutes: 0, targetMinutes: 0 })).toBe(false);
  });

  it('only fires inside the reminder window in the user\'s timezone', () => {
    expect(shouldSendEvening({ ...args, now: at('18:59'), studiedMinutes: 0, targetMinutes: 600 })).toBe(false);
    expect(shouldSendEvening({ ...args, now: at('19:00'), studiedMinutes: 0, targetMinutes: 600 })).toBe(true);
    expect(shouldSendEvening({ ...args, now: at('19:29'), studiedMinutes: 0, targetMinutes: 600 })).toBe(true);
    expect(shouldSendEvening({ ...args, now: at('19:30'), studiedMinutes: 0, targetMinutes: 600 })).toBe(false);
    expect(shouldSendEvening({ ...args, eveningTime: '20:15', now: at('20:20'), studiedMinutes: 0, targetMinutes: 600 })).toBe(true);
  });

  it('uses Bangla first, with the numbers from the spec', () => {
    const m = eveningMessage(130, 600);
    expect(m.title).toBe('আজ এখন পর্যন্ত 2h 10m। Target 10h। এখনই একটা session শুরু করো?');
  });
});

describe('forgotten timer', () => {
  const now = new Date('2026-12-20T12:00:00Z');
  const ago = (h: number) => new Date(now.getTime() - h * 3600_000);

  it('triggers at 3 hours and not before', () => {
    expect(shouldSendForgotten(ago(2.99), now)).toBe(false);
    expect(shouldSendForgotten(ago(3), now)).toBe(true);
    expect(shouldSendForgotten(ago(5), now)).toBe(true);
  });

  it('ignores stale timers and missing ones', () => {
    expect(shouldSendForgotten(ago(30), now)).toBe(false);
    expect(shouldSendForgotten(null, now)).toBe(false);
    expect(shouldSendForgotten(new Date('nope'), now)).toBe(false);
  });

  it('says how long it has been running', () => {
    expect(forgottenTimerMessage(3.2 * 3600_000).title).toBe('Timer 3 ঘণ্টা ধরে চলছে। থামাতে ভুলে গেছ?');
  });
});

describe('buddy message', () => {
  it('Bangla first line, tagged per buddy so repeats collapse', () => {
    const m = buddyLiveMessage('রাফি', 'Physics', 'u1');
    expect(m.title).toBe('রাফি Physics পড়া শুরু করেছে। তুমিও বসবে?');
    expect(m.tag).toBe('buddy-live-u1');
  });
});

// ---- delivery + dead subscription cleanup ----------------------------------------------------
function target(overrides: Partial<UserTarget> = {}): UserTarget {
  return {
    userId: 'u1',
    timeZone: DHAKA,
    prefs: DEFAULT_PREFS,
    sentToday: 0,
    lastRefAt: null,
    subs: [
      { endpoint: 'https://push.example/alive', p256dh: 'k', auth: 'a' },
      { endpoint: 'https://push.example/dead', p256dh: 'k', auth: 'a' },
    ],
    ...overrides,
  };
}

function deps(send: DispatchDeps['send']) {
  const drop = vi.fn(async () => undefined);
  const record = vi.fn(async () => undefined);
  const d: DispatchDeps = { now: dhaka('2026-12-20T12:00:00'), send, drop, record };
  return { d, drop, record };
}

describe('dead subscription cleanup', () => {
  const payload = buddyLiveMessage('Rafi', 'Physics', 'u2');

  it('removes a subscription answered with 410 or 404, keeps the working one, and logs the send', async () => {
    const send = vi.fn(async (sub: { endpoint: string }) => {
      if (sub.endpoint.endsWith('/dead')) throw Object.assign(new Error('gone'), { statusCode: 410 });
    });
    const { d, drop, record } = deps(send);
    const res = await deliver(target(), 'buddy_live', 'u2', payload, d);
    expect(res).toEqual({ sent: 1, dropped: 1, failed: [], skipped: null });
    expect(drop).toHaveBeenCalledTimes(1);
    expect(drop).toHaveBeenCalledWith('https://push.example/dead');
    expect(record).toHaveBeenCalledWith('u1', 'buddy_live', 'u2', ['https://push.example/alive']);
  });

  it('treats 404 as gone too, but keeps subscriptions on temporary errors', async () => {
    expect(isGoneError({ statusCode: 404 })).toBe(true);
    expect(isGoneError({ statusCode: 410 })).toBe(true);
    expect(isGoneError({ statusCode: 500 })).toBe(false);
    expect(isGoneError(new Error('network'))).toBe(false);

    const send = vi.fn(async () => {
      throw Object.assign(new Error('boom'), { statusCode: 503 });
    });
    const { d, drop, record } = deps(send);
    const res = await deliver(target(), 'buddy_live', 'u2', payload, d);
    expect(res).toEqual({ sent: 0, dropped: 0, failed: [503, 503], skipped: null });
    expect(drop).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled(); // nothing delivered => nothing logged
  });

  it('does not even try when the rules say no (quiet hours / cap)', async () => {
    const send = vi.fn(async () => undefined);
    const { d } = deps(send);
    d.now = dhaka('2026-12-20T23:30:00');
    expect((await deliver(target(), 'buddy_live', 'u2', payload, d)).skipped).toBe('quiet_hours');
    d.now = dhaka('2026-12-20T12:00:00');
    expect((await deliver(target({ sentToday: 3 }), 'buddy_live', 'u2', payload, d)).skipped).toBe('daily_cap');
    expect(send).not.toHaveBeenCalled();
  });
});

// ---- the time-based planner ------------------------------------------------------------------
function cronRow(over: Partial<CronRow> = {}): CronRow {
  return {
    uid: 'u1', ep: 'https://push.example/a', p256dh_key: 'k', auth_key: 'a', tz: DHAKA,
    enabled: true, buddy_live: true, buddy_joined: true, evening_reminder: true, forgotten_timer: true,
    evening_time: '19:00', sent_today: 0, last_ref_at: null,
    studied: 130, target: 600, timer_subject: null, timer_start: null, evening_sent: false, forgotten_sent: false,
    ...over,
  };
}

describe('cron planner', () => {
  const evening = dhaka('2026-12-20T19:10:00');

  it('plans one evening reminder per user per day (dedupe via the log)', () => {
    expect(planCron([cronRow()], evening).map((p) => p.type)).toEqual(['evening_reminder']);
    expect(planCron([cronRow({ evening_sent: true })], evening)).toEqual([]);
  });

  it('groups several devices of one user into a single plan', () => {
    const plans = planCron([cronRow(), cronRow({ ep: 'https://push.example/b' })], evening);
    expect(plans).toHaveLength(1);
    expect(plans[0].target.subs).toHaveLength(2);
  });

  it('skips users who studied at least half their target', () => {
    expect(planCron([cronRow({ studied: 400 })], evening)).toEqual([]);
  });

  it('nudges a forgotten timer once per timer', () => {
    const start = new Date(evening.getTime() - 3.5 * 3600_000).toISOString();
    const plans = planCron([cronRow({ timer_start: start, studied: 500 })], evening);
    expect(plans.map((p) => p.type)).toEqual(['forgotten_timer']);
    expect(plans[0].ref).toBe(String(Math.floor(Date.parse(start) / 1000)));
    expect(planCron([cronRow({ timer_start: start, studied: 500, forgotten_sent: true })], evening)).toEqual([]);
  });

  it('counts planned sends against the daily cap', () => {
    const start = new Date(evening.getTime() - 4 * 3600_000).toISOString();
    const plans = planCron([cronRow({ timer_start: start, sent_today: 2 })], evening);
    expect(plans.map((p) => p.type)).toEqual(['forgotten_timer', 'evening_reminder']);
    expect(plans[0].target.sentToday).toBe(2);
    expect(plans[1].target.sentToday).toBe(3); // the second one will be refused by the cap
  });

  it('maps SQL rows into per-user targets with defaults', () => {
    const [t] = groupTargets([cronRow({ enabled: null, evening_time: null, tz: null })], DEFAULT_PREFS);
    expect(t.timeZone).toBe('UTC');
    expect(t.prefs).toEqual(DEFAULT_PREFS);
  });
});

describe('when to ask for permission', () => {
  const now = Date.now();
  it('offers once, then not for two weeks after "Not now"', () => {
    expect(shouldOfferPush('off', null, now)).toBe(true);
    expect(shouldOfferPush('off', now - 1000, now)).toBe(false);
    expect(shouldOfferPush('off', now - 15 * 24 * 3600_000, now)).toBe(true);
  });
  it('never offers when already on, blocked or unsupported; iPhone gets the install guide', () => {
    for (const s of ['on', 'denied', 'unsupported'] as const) expect(shouldOfferPush(s, null, now)).toBe(false);
    expect(shouldOfferPush('ios-install', null, now)).toBe(true);
    expect(isIosNotInstalled('Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X)', false)).toBe(true);
    expect(isIosNotInstalled('Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X)', true)).toBe(false);
    expect(isIosNotInstalled('Mozilla/5.0 (Linux; Android 13)', false)).toBe(false);
  });
});
