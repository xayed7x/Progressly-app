import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { isPushConfigured, sendWebPush } from '@/server/push';
import { decideCron, decideMorning, decideWeekly, type CronRow, type MorningContext, type MorningRow, type WeeklyRow } from '@/lib/push/cron';
import { AI_SYSTEM_PROMPT, buildAiPrompt, enrichWithAi, type AiContext } from '@/lib/push/ai';
import { generateText, geminiConfigured } from '@/server/ai/gemini';
import { canNotify, localParts } from '@/lib/push/rules';
import { deliver, type DispatchDeps } from '@/lib/push/dispatch';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function authorized(request: Request): boolean {
  const expected = process.env.CRON_SECRET;
  if (!expected) return false;
  const bearer = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  const given = request.headers.get('x-cron-secret') ?? bearer ?? '';
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function bump(map: Record<string, number>, key: string | number) {
  map[String(key)] = (map[String(key)] ?? 0) + 1;
}

/** One structured line per run: counts and status codes only, never user content. */
function logRun(summary: Record<string, unknown>) {
  console.log(JSON.stringify({ evt: 'cron_notify', ...summary }));
}

/**
 * Evening reminders + forgotten-timer nudges. Called every 15 minutes by Supabase pg_cron/pg_net.
 * No user session and no service-role key: the SQL functions it uses check the same secret
 * against Supabase Vault.
 *
 * Dry run: send `x-cron-dry-run: 1` (same secret). Returns every decision, sends nothing and
 * writes nothing.
 */
export async function POST(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const dryRun = request.headers.get('x-cron-dry-run') === '1';
  const configured = isPushConfigured();
  if (!configured && !dryRun) {
    logRun({ skipped: 'push_not_configured' });
    return NextResponse.json({ ok: true, skipped: 'push_not_configured' });
  }

  const secret = process.env.CRON_SECRET!;
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const res = await supabase.rpc('cron_push_candidates', { p_secret: secret });
  if (res.error) {
    console.error('[cron] candidates failed', { code: res.error.code ?? 'unknown' });
    return NextResponse.json({ error: 'Could not load candidates.' }, { status: 500 });
  }

  const rows = (res.data ?? []) as CronRow[];
  const now = new Date();
  const evening = decideCron(rows, now);

  // Friday-night week result. Needs migration 009; if it is missing, the rest still runs.
  const weeklyRes = await supabase.rpc('cron_weekly_candidates', { p_secret: secret });
  if (weeklyRes.error) console.warn('[cron] weekly candidates unavailable', { code: weeklyRes.error.code ?? 'unknown' });
  const weeklyRows = (weeklyRes.error ? [] : (weeklyRes.data ?? [])) as WeeklyRow[];
  const planned = new Map<string, number>();
  for (const p of evening.plans) planned.set(p.target.userId, (planned.get(p.target.userId) ?? 0) + 1);
  const weekly = decideWeekly(weeklyRows, now, planned);

  for (const p of weekly.plans) planned.set(p.target.userId, (planned.get(p.target.userId) ?? 0) + 1);

  // Morning plan (opt-in) + the few numbers the plan / AI texts may use. Needs migration 010.
  const morningRes = await supabase.rpc('cron_morning_candidates', { p_secret: secret });
  if (morningRes.error) console.warn('[cron] morning candidates unavailable', { code: morningRes.error.code ?? 'unknown' });
  const morningRows = (morningRes.error ? [] : (morningRes.data ?? [])) as MorningRow[];

  const contextUsers = Array.from(
    new Set([...morningRows.map((r) => r.uid), ...evening.plans.map((p) => p.target.userId), ...weekly.plans.map((p) => p.target.userId)])
  );
  const contexts = new Map<string, AiContext>();
  if (contextUsers.length > 0) {
    const ctxRes = await supabase.rpc('cron_ai_context', { p_secret: secret, p_users: contextUsers });
    if (ctxRes.error) console.warn('[cron] ai context unavailable', { code: ctxRes.error.code ?? 'unknown' });
    for (const r of (ctxRes.error ? [] : (ctxRes.data ?? [])) as AiContext[]) contexts.set(r.uid, r);
  }
  const morning = decideMorning(morningRows, now, contexts as ReadonlyMap<string, MorningContext>, planned);

  let plans = [...evening.plans, ...weekly.plans, ...morning.plans];
  const decisions = [...evening.decisions, ...weekly.decisions, ...morning.decisions];

  // AI-written texts: only for sends that will really go out, always with the template as fallback.
  let ai: Record<string, number> | null = null;
  if (!dryRun && geminiConfigured()) {
    const willSend = (p: (typeof plans)[number]) =>
      p.target.subs.length > 0 &&
      canNotify({ type: p.type, prefs: p.target.prefs, now, timeZone: p.target.timeZone, sentToday: p.target.sentToday, lastRefAt: p.target.lastRefAt }).ok;
    const eligible = plans.filter(willSend);
    const enriched = await enrichWithAi(eligible, contexts, {
      localDate: (tz) => localParts(now, tz).dateKey,
      consume: async (userId, date) => {
        const r = await supabase.rpc('cron_consume_ai_text', { p_secret: secret, p_user: userId, p_date: date });
        return !r.error && r.data === true;
      },
      generate: (facts) =>
        Promise.race([
          generateText({ system: AI_SYSTEM_PROMPT, prompt: buildAiPrompt(facts), maxOutputTokens: 256, temperature: 0.7 }, 'notify'),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 12_000)),
        ]),
    });
    const byRef = new Map(eligible.map((p, i) => [p, enriched.plans[i]]));
    plans = plans.map((p) => byRef.get(p) ?? p);
    ai = enriched.stats as unknown as Record<string, number>;
  }

  const skipped: Record<string, number> = {};
  const failed: Record<string, number> = {};
  for (const d of decisions) if (!d.planned) bump(skipped, `${d.type}:${d.reason}`);

  if (dryRun) {
    const verdicts = plans.map((plan) => {
      const v = canNotify({
        type: plan.type,
        prefs: plan.target.prefs,
        now,
        timeZone: plan.target.timeZone,
        sentToday: plan.target.sentToday,
        lastRefAt: plan.target.lastRefAt,
      });
      return {
        user: plan.target.userId.slice(0, 8),
        type: plan.type,
        devices: plan.target.subs.length,
        wouldSend: v.ok && plan.target.subs.length > 0,
        blockedBy: v.ok ? (plan.target.subs.length === 0 ? 'no_devices' : null) : v.reason,
      };
    });
    return NextResponse.json({
      ok: true,
      dryRun: true,
      pushConfigured: configured,
      now: now.toISOString(),
      candidates: new Set(rows.map((r) => r.uid)).size,
      decisions: decisions.map((d) => ({ ...d, userId: d.userId.slice(0, 8) })),
      verdicts,
    });
  }

  const deps: DispatchDeps = {
    now,
    send: sendWebPush,
    drop: async (endpoint) => {
      await supabase.rpc('cron_drop_subscription', { p_secret: secret, p_endpoint: endpoint });
    },
    record: async (userId, type, ref, endpoints) => {
      await supabase.rpc('cron_record_push', {
        p_secret: secret,
        p_user: userId,
        p_type: type,
        p_ref: ref,
        p_endpoints: endpoints,
      });
    },
  };

  let sent = 0;
  let dropped = 0;
  const blocked: Record<string, number> = {};
  for (const plan of plans) {
    try {
      const r = await deliver(plan.target, plan.type, plan.ref, plan.payload, deps);
      sent += r.sent;
      dropped += r.dropped;
      if (r.skipped) bump(blocked, `${plan.type}:${r.skipped}`);
      for (const code of r.failed) bump(failed, code);
    } catch {
      bump(failed, 'exception');
    }
  }
  logRun({
    candidates: new Set(rows.map((r) => r.uid)).size,
    devices: rows.length,
    planned: plans.length,
    skipped,
    blocked,
    sent,
    dropped,
    failed,
    ai,
  });
  return NextResponse.json({ ok: true, planned: plans.length, sent, dropped, blocked, failed });
}
