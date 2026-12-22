import 'server-only';
import * as webpush from 'web-push';
import { z } from 'zod';
import type { Ctx } from './context';
import { badRequest, unwrap } from './errors';
import { trackEvent } from './events';
import { vapidSubject } from '@/lib/contact';
import { isStudyCategory } from '@/lib/study';
import { deliver, groupTargets, type DispatchDeps, type PushSub, type TargetRow } from '@/lib/push/dispatch';
import { buddyJoinedMessage, buddyLiveMessage, testMessage, type PushPayload } from '@/lib/push/messages';
import { DEFAULT_PREFS, parseClock, type PushPrefs } from '@/lib/push/rules';

type Supabase = Ctx['supabase'];

// ------------------------------------------------------------------ web-push
let configured: boolean | null = null;

/** VAPID keys come from env. Without them every send is a quiet no-op (local dev, previews). */
export function isPushConfigured(): boolean {
  if (configured !== null) return configured;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  const subject = vapidSubject();
  if (pub && priv && subject) {
    webpush.setVapidDetails(subject, pub, priv);
    configured = true;
  } else {
    configured = false;
  }
  return configured;
}

export async function sendWebPush(sub: PushSub, payload: PushPayload): Promise<void> {
  await webpush.sendNotification(
    { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
    JSON.stringify(payload),
    { TTL: 60 * 60, urgency: 'normal' }
  );
}

/** Delivery plumbing for a signed-in caller: the SECURITY DEFINER functions of migration 007. */
export function userDeps(supabase: Supabase, now: Date): DispatchDeps {
  return {
    now,
    send: sendWebPush,
    drop: async (endpoint) => {
      await supabase.rpc('drop_push_subscription', { p_endpoint: endpoint });
    },
    record: async (userId, type, ref, endpoints) => {
      await supabase.rpc('record_push', { p_user: userId, p_type: type, p_ref: ref, p_endpoints: endpoints });
    },
  };
}

/** Push is a nice-to-have: it must never break the request that triggered it. */
async function safely(op: string, fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
  } catch {
    console.error('[push] failed', { op });
  }
}

function firstName(name: string | null | undefined, fallback: string): string {
  return (name ?? '').trim().split(/\s+/)[0] || fallback;
}

async function ownProfile(supabase: Supabase, userId: string) {
  const res = await supabase
    .from('study_profiles')
    .select('display_name, subjects, show_live_status')
    .eq('user_id', userId)
    .maybeSingle();
  return (res.data ?? null) as { display_name: string; subjects: string[] | null; show_live_status: boolean } | null;
}

// ---------------------------------------------------- (a) buddy started studying
export async function notifyBuddiesStarted(ctx: Ctx, subject: string): Promise<void> {
  if (!isPushConfigured()) return;
  await safely('buddy_live', async () => {
    const me = await ownProfile(ctx.supabase, ctx.userId);
    // Only people who share their live status, and only for real study subjects.
    if (!me || !me.show_live_status || !isStudyCategory(subject, me.subjects ?? [])) return;

    const res = await ctx.supabase.rpc('push_targets', { p_only: null, p_type: 'buddy_live', p_ref: ctx.userId });
    const targets = groupTargets(((res.data ?? []) as TargetRow[]), DEFAULT_PREFS);
    const payload = buddyLiveMessage(firstName(me.display_name, 'Buddy'), subject, ctx.userId);
    const deps = userDeps(ctx.supabase, new Date());
    for (const target of targets) await deliver(target, 'buddy_live', ctx.userId, payload, deps);
  });
}

// --------------------------------------------------------- (b) buddy joined
export async function listBuddyIds(supabase: Supabase): Promise<string[]> {
  const res = await supabase.rpc('get_buddy_summaries', { p_date: new Date().toISOString().slice(0, 10) });
  return ((res.data ?? []) as { buddy_id: string }[]).map((r) => r.buddy_id);
}

/** `before` = my buddies before accepting; whoever is new afterwards is the inviter. */
export async function notifyInviterJoined(supabase: Supabase, userId: string, before: string[]): Promise<void> {
  if (!isPushConfigured()) return;
  await safely('buddy_joined', async () => {
    const known = new Set(before);
    const fresh = (await listBuddyIds(supabase)).filter((id) => !known.has(id));
    if (fresh.length === 0) return;
    const me = await ownProfile(supabase, userId);
    const payload = buddyJoinedMessage(firstName(me?.display_name, 'Someone'), userId);
    const deps = userDeps(supabase, new Date());
    for (const inviterId of fresh) {
      const res = await supabase.rpc('push_targets', { p_only: inviterId, p_type: 'buddy_joined', p_ref: userId });
      for (const target of groupTargets((res.data ?? []) as TargetRow[], DEFAULT_PREFS)) {
        await deliver(target, 'buddy_joined', userId, payload, deps);
      }
    }
  });
}

// ------------------------------------------------------------ device + prefs
const subscribeSchema = z.object({
  endpoint: z.string().url().startsWith('https://').max(2048),
  keys: z.object({ p256dh: z.string().min(1).max(256), auth: z.string().min(1).max(128) }),
  user_agent: z.string().max(512).optional(),
});

export async function subscribeDevice(ctx: Ctx, input: unknown): Promise<{ success: true }> {
  const parsed = subscribeSchema.safeParse(input);
  if (!parsed.success) throw badRequest('Invalid subscription.');
  unwrap(
    'push.subscribe',
    await ctx.supabase.rpc('claim_push_subscription', {
      p_endpoint: parsed.data.endpoint,
      p_p256dh: parsed.data.keys.p256dh,
      p_auth: parsed.data.keys.auth,
      p_user_agent: parsed.data.user_agent ?? null,
    })
  );
  trackEvent(ctx.supabase, 'push_enabled');
  return { success: true };
}

export async function unsubscribeDevice(ctx: Ctx, input: unknown): Promise<{ success: true }> {
  const parsed = z.object({ endpoint: z.string().url().max(2048) }).safeParse(input);
  if (!parsed.success) throw badRequest('Invalid subscription.');
  unwrap(
    'push.unsubscribe',
    await ctx.supabase.from('push_subscriptions').delete().eq('endpoint', parsed.data.endpoint).eq('user_id', ctx.userId).select('id')
  );
  return { success: true };
}

const prefsSchema = z.object({
  enabled: z.boolean().optional(),
  buddy_live: z.boolean().optional(),
  buddy_joined: z.boolean().optional(),
  evening_reminder: z.boolean().optional(),
  forgotten_timer: z.boolean().optional(),
  weekly_result: z.boolean().optional(),
  morning_plan: z.boolean().optional(),
  morning_time: z
    .string()
    .refine((v) => {
      const m = parseClock(v);
      return m !== null && m >= 7 * 60 && m < 12 * 60;
    }, 'Pick a time between 07:00 and 12:00.')
    .optional(),
  evening_time: z.string().refine((v) => parseClock(v) !== null, 'Invalid time.').optional(),
});

export async function getPrefs(ctx: Ctx): Promise<{ prefs: PushPrefs; devices: number }> {
  const [p, s] = await Promise.all([
    ctx.supabase.from('notification_prefs').select('*').eq('user_id', ctx.userId).maybeSingle(),
    ctx.supabase.from('push_subscriptions').select('id').eq('user_id', ctx.userId),
  ]);
  const row = unwrap('push.prefs', p) as Partial<PushPrefs> | null;
  const devices = ((unwrap('push.devices', s) ?? []) as unknown[]).length;
  return {
    prefs: { ...DEFAULT_PREFS, ...(row ?? {}), evening_time: (row?.evening_time ?? DEFAULT_PREFS.evening_time).slice(0, 5),
      morning_time: (row?.morning_time ?? DEFAULT_PREFS.morning_time).slice(0, 5) },
    devices,
  };
}

export async function updatePrefs(ctx: Ctx, input: unknown): Promise<{ prefs: PushPrefs; devices: number }> {
  const parsed = prefsSchema.safeParse(input);
  if (!parsed.success) throw badRequest(parsed.error.issues[0]?.message ?? 'Invalid settings.');
  unwrap(
    'push.prefs.save',
    await ctx.supabase
      .from('notification_prefs')
      .upsert({ user_id: ctx.userId, ...parsed.data, updated_at: ctx.now.toISOString() }, { onConflict: 'user_id' })
      .select('user_id')
      .single()
  );
  return getPrefs(ctx);
}

/** "Send test notification": every device of the caller, ignoring quiet hours and caps. */
export async function sendTest(ctx: Ctx): Promise<{ sent: number }> {
  if (!isPushConfigured()) throw badRequest('Notifications are not set up on the server yet.');
  const rows = (unwrap(
    'push.test.list',
    await ctx.supabase.from('push_subscriptions').select('endpoint, p256dh, auth').eq('user_id', ctx.userId)
  ) ?? []) as PushSub[];
  if (rows.length === 0) throw badRequest('No device is registered yet. Turn notifications on first.');
  let sent = 0;
  for (const sub of rows) {
    try {
      await sendWebPush(sub, testMessage());
      sent++;
      await ctx.supabase
        .from('push_subscriptions')
        .update({ last_success_at: ctx.now.toISOString() })
        .eq('endpoint', sub.endpoint)
        .eq('user_id', ctx.userId);
    } catch (err) {
      const code = (err as { statusCode?: number }).statusCode;
      console.error('[push] test send failed', { status: code ?? null });
      if (code === 404 || code === 410) {
        await ctx.supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint).eq('user_id', ctx.userId);
      }
    }
  }
  if (sent === 0) throw badRequest('Could not reach this device. Turn notifications off and on again.');
  return { sent };
}
