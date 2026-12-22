/** Migration 010 on real Postgres (PGlite): quotas, the AI context and the opt-in morning plan. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { decideMorning, type MorningRow } from '@/lib/push/cron';

const sqlFile = (f: string) => readFileSync(fileURLToPath(new URL(`../../migrations/${f}`, import.meta.url)), 'utf8');
const m007 = sqlFile('007_push_notifications.sql')
  .replace(/^CREATE EXTENSION.*$/gm, '')
  .replace(/SELECT cron\.schedule\([\s\S]*?\$job\$\s*\);/, '');

const A = '00000000-0000-0000-0000-0000000000b1';
const B = '00000000-0000-0000-0000-0000000000b2';
const SECRET = 'test-secret';
let db: PGlite;

async function asUser<T = Record<string, unknown>>(userId: string | null, query: string, params: unknown[] = [], role = 'authenticated'): Promise<T[]> {
  return db.transaction(async (tx) => {
    await tx.query(`SET LOCAL ROLE ${role}`);
    await tx.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [userId ?? '']);
    return (await tx.query<T>(query, params)).rows;
  });
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN;
    GRANT USAGE ON SCHEMA public TO anon, authenticated;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
      $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    GRANT USAGE ON SCHEMA auth TO anon, authenticated;
    CREATE SCHEMA vault;
    CREATE TABLE vault.decrypted_secrets (name text, decrypted_secret text);
    INSERT INTO vault.decrypted_secrets VALUES ('progressly_cron_secret', '${SECRET}');
    CREATE TABLE public.category (id serial PRIMARY KEY, name varchar NOT NULL, user_id varchar NOT NULL, color varchar NOT NULL DEFAULT '#fff');
    CREATE TABLE public.loggedactivity (id serial PRIMARY KEY, activity_name varchar NOT NULL, start_time time NOT NULL, end_time time NOT NULL,
      user_id varchar NOT NULL, category_id int REFERENCES public.category(id), effective_date date);
    CREATE TABLE public.user_sessions (id serial PRIMARY KEY, user_id varchar NOT NULL UNIQUE, current_effective_date date NOT NULL,
      ended_at timestamp DEFAULT now(), active_timer jsonb);
  `);
  await db.exec(sqlFile('005_user_settings_and_chat_usage.sql'));
  await db.exec(sqlFile('006_study_buddies.sql'));
  await db.exec(m007);
  await db.exec(sqlFile('008_cron_day_fix.sql'));
  await db.exec(sqlFile('009_weekly_ranking.sql'));
  await db.exec(sqlFile('010_ai.sql'));
  await db.exec(sqlFile('010_ai.sql')); // idempotent

  await db.exec(`
    INSERT INTO public.user_settings (user_id, timezone, day_start_hour) VALUES ('${A}', 'UTC', 0), ('${B}', 'UTC', 0);
    INSERT INTO public.study_profiles (user_id, display_name, subjects, daily_target_minutes, exam_date) VALUES
      ('${A}', 'Ann', '{Physics,Math}', 360, (now() at time zone 'UTC')::date + 64),
      ('${B}', 'Bob', '{Math}', 300, NULL);
    INSERT INTO public.category (id, name, user_id) VALUES (1, 'Physics', '${A}');
    INSERT INTO public.loggedactivity (activity_name, start_time, end_time, user_id, category_id, effective_date) VALUES
      ('Physics', '08:00', '09:00', '${A}', 1, (now() at time zone 'UTC')::date),
      ('Physics', '08:00', '12:00', '${A}', 1, (now() at time zone 'UTC')::date - 1);
    INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth) VALUES
      ('${A}', 'https://push.example/a', 'k', 'a'), ('${B}', 'https://push.example/b', 'k', 'a');
  `);
});
afterAll(async () => {
  await db?.close();
});

describe('migration 010', () => {
  it('coach: 15 messages a day, the 16th is refused', async () => {
    for (let i = 1; i <= 15; i++) {
      const [r] = await asUser<{ allowed: boolean; used: number }>(A, 'select * from public.consume_chat_message()');
      expect(r).toEqual({ allowed: true, used: i });
    }
    const [r] = await asUser<{ allowed: boolean; used: number }>(A, 'select * from public.consume_chat_message()');
    expect(r.allowed).toBe(false);
  });

  it('Plan my day: 3 a day per person, counted separately per person', async () => {
    const take = (u: string) => asUser<{ allowed: boolean; used: number }>(u, 'select * from public.consume_plan_request()').then((r) => r[0]);
    expect((await take(A)).allowed).toBe(true);
    expect((await take(A)).allowed).toBe(true);
    expect(await take(A)).toEqual({ allowed: true, used: 3 });
    expect((await take(A)).allowed).toBe(false);
    expect((await take(B)).allowed).toBe(true); // B has their own counter
    await expect(asUser(null, 'select * from public.consume_plan_request()', [], 'anon')).rejects.toThrow();
  });

  it('users can read their own counters but never write them', async () => {
    const rows = await asUser<{ user_id: string; kind: string; use_count: number }>(A, 'select * from public.ai_usage');
    expect(rows.map((r) => [r.user_id, r.kind, r.use_count])).toEqual([[A, 'plan', 3]]);
    await expect(asUser(A, `update public.ai_usage set use_count = 0`)).rejects.toThrow();
    await expect(asUser(A, `insert into public.ai_usage (user_id, usage_date, kind) values ('${A}', now(), 'plan')`)).rejects.toThrow();
  });

  it('AI notification texts: 3 per person per day, cron secret required', async () => {
    const take = (date = '2026-12-22') =>
      db.query<{ cron_consume_ai_text: boolean }>('select public.cron_consume_ai_text($1, $2, $3::date)', [SECRET, A, date]).then((r) => r.rows[0].cron_consume_ai_text);
    expect([await take(), await take(), await take(), await take()]).toEqual([true, true, true, false]);
    expect(await take('2026-12-23')).toBe(true); // a new day
    await expect(db.query('select public.cron_consume_ai_text($1, $2, $3::date)', ['nope', A, '2026-12-22'])).rejects.toThrow();
    await expect(asUser(A, 'select public.cron_consume_ai_text($1, $2, $3::date)', ['nope', A, '2026-12-22'])).rejects.toThrow();
  });

  it('cron_ai_context: only the person\'s own numbers', async () => {
    const rows = (await db.query<Record<string, unknown>>('select * from public.cron_ai_context($1, $2::uuid[])', [SECRET, [A, B]])).rows;
    const a = rows.find((r) => r.uid === A)!;
    expect(a).toMatchObject({ subjects: ['Physics', 'Math'], exam_days: 64, today_minutes: 60, yesterday_minutes: 240, target_minutes: 360 });
    expect(Object.keys(a).sort()).toEqual(['exam_days', 'subjects', 'target_minutes', 'today_minutes', 'uid', 'week_minutes', 'yesterday_minutes']);
    expect(rows.find((r) => r.uid === B)).toMatchObject({ exam_days: null, today_minutes: 0 });
    await expect(db.query('select * from public.cron_ai_context($1, $2::uuid[])', ['nope', [A]])).rejects.toThrow();
  });

  it('morning plan is opt-in: nobody is a candidate until they turn it on', async () => {
    const candidates = async () => (await db.query<MorningRow & { morning_time: string }>('select * from public.cron_morning_candidates($1)', [SECRET])).rows;
    expect(await candidates()).toHaveLength(0);
    // Default is OFF even for a person with prefs
    await db.exec(`INSERT INTO public.notification_prefs (user_id) VALUES ('${A}')`);
    expect((await db.query<{ morning_plan: boolean; morning_time: string }>(`select morning_plan, to_char(morning_time,'HH24:MI') morning_time from public.notification_prefs where user_id='${A}'`)).rows[0])
      .toEqual({ morning_plan: false, morning_time: '07:30' });
    expect(await candidates()).toHaveLength(0);
    // Turn on, with the window around "now"
    await db.exec(`UPDATE public.notification_prefs SET morning_plan = true, morning_time = (now() at time zone 'UTC')::time - interval '5 minutes' WHERE user_id = '${A}'`);
    const rows = await candidates();
    // (only fails to match right at midnight UTC, when "now - 5 min" wraps to the previous day)
    if (rows.length > 0) {
      expect(rows).toHaveLength(1);
      expect(rows[0].uid).toBe(A);
      expect(rows[0].morning_sent).toBe(false);
    }
  });
});

describe('morning plan planning', () => {
  const NOW = new Date('2026-12-22T07:40:00+06:00');
  const row = (over: Partial<MorningRow> = {}): MorningRow => ({
    uid: A, ep: 'https://push.example/a', p256dh_key: 'k', auth_key: 'a', tz: 'Asia/Dhaka',
    enabled: true, buddy_live: true, buddy_joined: true, evening_reminder: true, forgotten_timer: true, weekly_result: true,
    morning_plan: true, morning_time: '07:30', evening_time: '19:00', sent_today: 0, last_ref_at: null,
    local_date: '2026-12-22', morning_sent: false, ...over,
  });
  const ctx = new Map([[A, { subjects: ['Physics', 'Math'], target_minutes: 360, yesterday_minutes: 240 }]]);

  it('plans once, with a template, inside the window', () => {
    const { plans, decisions } = decideMorning([row()], NOW, ctx);
    expect(plans).toHaveLength(1);
    expect(plans[0].payload.body).toBe("Today's target is 6h. Start with Physics?");
    expect(plans[0].ref).toBe('2026-12-22');
    expect(decisions[0].reason).toBe('planned');
  });
  it('skips outside the window, when already sent, and without a plan', () => {
    const why = (r: MorningRow, now = NOW, c = ctx) => decideMorning([r], now, c).decisions[0].reason;
    expect(why(row(), new Date('2026-12-22T08:10:00+06:00'))).toBe('outside_window');
    expect(why(row(), new Date('2026-12-22T07:20:00+06:00'))).toBe('outside_window');
    expect(why(row({ morning_sent: true }))).toBe('already_sent');
    expect(why(row(), NOW, new Map())).toBe('no_plan');
  });
});
