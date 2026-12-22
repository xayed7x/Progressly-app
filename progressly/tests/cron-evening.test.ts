/**
 * Regression: the evening reminder never fired in production.
 * Cause: cron_push_candidates() (007) took "today" from user_sessions.current_effective_date,
 * which is only written on the first timer / "End day", so it can hold YESTERDAY and the cron
 * counted yesterday's study minutes. Migration 008 computes the day from day_start_hour.
 * Real Postgres (PGlite) runs the real 006 + 007 + 008 SQL.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { decideCron, planCron, type CronRow } from '@/lib/push/cron';

const sql = (f: string) => readFileSync(fileURLToPath(new URL(`../../migrations/${f}`, import.meta.url)), 'utf8');
// pg_cron / pg_net / vault do not exist in PGlite: drop the extension lines and the schedule block.
const m007 = sql('007_push_notifications.sql')
  .replace(/^CREATE EXTENSION.*$/gm, '')
  .replace(/SELECT cron\.schedule\([\s\S]*?\$job\$\s*\);/, '');

const U = '00000000-0000-0000-0000-0000000000d1';
const SECRET = 'test-secret';
const DHAKA = 'Asia/Dhaka';
const dhaka = (iso: string) => new Date(`${iso}+06:00`);

let db: PGlite;

async function candidates(): Promise<CronRow[]> {
  const res = await db.query<CronRow>('select * from public.cron_push_candidates($1)', [SECRET]);
  return res.rows;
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
    CREATE TABLE public.user_settings (user_id varchar PRIMARY KEY, timezone text NOT NULL DEFAULT 'UTC');
  `);
  await db.exec(sql('006_study_buddies.sql'));
  await db.exec(m007);

  // Today's case: Asia/Dhaka, target 600, studied 26 min TODAY but 400 min YESTERDAY.
  // user_sessions still holds yesterday as the "effective date" (seeded by an earlier timer).
  await db.exec(`
    INSERT INTO public.user_settings (user_id, timezone) VALUES ('${U}', '${DHAKA}');
    INSERT INTO public.study_profiles (user_id, display_name, subjects, daily_target_minutes) VALUES ('${U}', 'Zed', '{Physics}', 600);
    INSERT INTO public.category (id, name, user_id) VALUES (1, 'Physics', '${U}');
    INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth) VALUES
      ('${U}', 'https://push.example/1', 'k', 'a'), ('${U}', 'https://push.example/2', 'k', 'a'), ('${U}', 'https://push.example/3', 'k', 'a');
    INSERT INTO public.notification_prefs (user_id, enabled, evening_reminder, evening_time) VALUES ('${U}', true, true, '19:00');
    INSERT INTO public.user_sessions (user_id, current_effective_date, ended_at)
      VALUES ('${U}', ((now() AT TIME ZONE '${DHAKA}')::date - 1), now() AT TIME ZONE 'utc');
    INSERT INTO public.loggedactivity (activity_name, start_time, end_time, user_id, category_id, effective_date) VALUES
      ('Physics', '08:00', '14:40', '${U}', 1, ((now() AT TIME ZONE '${DHAKA}')::date - 1)),
      ('Physics', '09:00', '09:26', '${U}', 1, ((now() AT TIME ZONE '${DHAKA}')::date));
  `);
});

afterAll(async () => {
  await db?.close();
});

describe('cron_push_candidates day selection (migration 008)', () => {
  it('007 reproduces the bug: it counts YESTERDAY (400 min) because the session row says yesterday', async () => {
    // Migration 007 is the only one applied so far: the real production function, on today's data.
    const old = { rows: await candidates() };
    expect(old.rows[0].studied).toBe(400); // yesterday's minutes, so 400 >= 50% of 600: no reminder
  });

  it('008 counts TODAY: 26 of 600 minutes', async () => {
    await db.exec(`UPDATE public.user_settings SET timezone = '${DHAKA}'`);
    await db.exec(sql('008_cron_day_fix.sql'));
    // Make the test independent of the wall clock: the day starts at midnight for this user.
    await db.exec(`UPDATE public.user_settings SET day_start_hour = 0`);
    const rows = await candidates();
    expect(rows).toHaveLength(3); // 3 devices
    expect(rows[0].studied).toBe(26);
    expect(rows[0].target).toBe(600);
    expect(rows[0].evening_sent).toBe(false);
  });

  it('a recent manual "End day" can only move the day forward, never past today', async () => {
    await db.exec(`UPDATE public.user_sessions SET current_effective_date = (now() AT TIME ZONE '${DHAKA}')::date + 3, ended_at = now() AT TIME ZONE 'utc'`);
    expect((await candidates())[0].studied).toBe(26); // future date ignored
    await db.exec(`UPDATE public.user_sessions SET current_effective_date = (now() AT TIME ZONE '${DHAKA}')::date - 1`);
    expect((await candidates())[0].studied).toBe(26);
  });

  it('refuses a wrong secret', async () => {
    await expect(db.query('select * from public.cron_push_candidates($1)', ['nope'])).rejects.toThrow();
  });
});

describe('evening reminder planning (today\'s production case)', () => {
  const row = (over: Partial<CronRow> = {}): CronRow => ({
    uid: U, ep: 'https://push.example/1', p256dh_key: 'k', auth_key: 'a', tz: DHAKA,
    enabled: true, buddy_live: true, buddy_joined: true, evening_reminder: true, forgotten_timer: true,
    evening_time: '19:00', sent_today: 0, last_ref_at: null,
    studied: 26, target: 600, timer_subject: null, timer_start: null, evening_sent: false, forgotten_sent: false,
    ...over,
  });

  it.each(['19:00', '19:15'])('plans one evening reminder at %s Dhaka (26 of 600 min)', (hhmm) => {
    const plans = planCron([row()], dhaka(`2026-12-22T${hhmm}:00`));
    expect(plans.map((p) => p.type)).toEqual(['evening_reminder']);
    expect(plans[0].ref).toBe('2026-12-22');
  });

  it('explains every skip', () => {
    const why = (over: Partial<CronRow>, at = '19:00') =>
      decideCron([row(over)], dhaka(`2026-12-22T${at}:00`)).decisions.find((d) => d.type === 'evening_reminder')!.reason;
    expect(why({})).toBe('planned');
    expect(why({}, '18:45')).toBe('outside_window');
    expect(why({}, '19:30')).toBe('outside_window');
    expect(why({ studied: 400 })).toBe('above_threshold');
    expect(why({ target: 0 })).toBe('no_target');
    expect(why({ evening_sent: true })).toBe('already_sent');
  });
});
