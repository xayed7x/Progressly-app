import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { isPushConfigured, sendWebPush } from '@/server/push';
import { planCron, type CronRow } from '@/lib/push/cron';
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

/**
 * Evening reminders + forgotten-timer nudges. Called every 15 minutes by Supabase pg_cron/pg_net.
 * No user session and no service-role key: the SQL functions it uses check the same secret
 * against Supabase Vault.
 */
export async function POST(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!isPushConfigured()) return NextResponse.json({ ok: true, skipped: 'push_not_configured' });

  const secret = process.env.CRON_SECRET!;
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const res = await supabase.rpc('cron_push_candidates', { p_secret: secret });
  if (res.error) {
    console.error('[cron] candidates failed', { code: res.error.code ?? 'unknown' });
    return NextResponse.json({ error: 'Could not load candidates.' }, { status: 500 });
  }

  const now = new Date();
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
  const plans = planCron((res.data ?? []) as CronRow[], now);
  for (const plan of plans) {
    try {
      const r = await deliver(plan.target, plan.type, plan.ref, plan.payload, deps);
      sent += r.sent;
      dropped += r.dropped;
    } catch {
      console.error('[cron] delivery failed', { type: plan.type });
    }
  }
  return NextResponse.json({ ok: true, planned: plans.length, sent, dropped });
}
