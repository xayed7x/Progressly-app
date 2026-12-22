/**
 * Part 4: weekly ranking. Pure helpers, the Friday-night notification plan, and the real SQL
 * (006 + 007 + 008 + 009) on PGlite: totals only, buddies only, study scope only.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { rankEntries, rankingLine, weekRange, type RankingRow } from '@/lib/ranking';
import { weeklySkipReason } from '@/lib/push/rules';
import { decideWeekly, type WeeklyRow } from '@/lib/push/cron';
import { weeklyResultMessage } from '@/lib/push/messages';
import { deliver, type DispatchDeps } from '@/lib/push/dispatch';
import { DEFAULT_PREFS } from '@/lib/push/rules';

const row = (id: string, name: string, minutes: number, me = false): RankingRow => ({ buddy_id: id, display_name: name, minutes, is_me: me });

describe('weekRange', () => {
  it('is Saturday to Friday by default', () => {
    // 2026-12-22 is a Tuesday: the week started Saturday 2026-12-19.
    expect(weekRange('2026-12-22', 6)).toEqual({ from: '2026-12-19', to: '2026-12-25' });
    expect(weekRange('2026-12-19', 6)).toEqual({ from: '2026-12-19', to: '2026-12-25' }); // Saturday itself
    expect(weekRange('2026-12-25', 6)).toEqual({ from: '2026-12-19', to: '2026-12-25' }); // Friday is the last day
  });
  it('can start on Monday', () => {
    expect(weekRange('2026-12-22', 1)).toEqual({ from: '2026-12-21', to: '2026-12-27' });
  });
});

describe('ranking line', () => {
  it('says how far behind the person just above', () => {
    const e = rankEntries([row('a', 'Rafi', 300), row('b', 'Me', 260, true), row('c', 'Nila', 100)]);
    expect(e.map((x) => [x.display_name, x.rank])).toEqual([['Rafi', 1], ['Me', 2], ['Nila', 3]]);
    expect(rankingLine(e)).toBe('40m behind Rafi');
  });
  it('says #1 with the lead', () => {
    const e = rankEntries([row('a', 'Rafi', 100), row('b', 'Me', 190, true)]);
    expect(rankingLine(e)).toBe("You're #1 this week, 1h 30m ahead of Rafi");
  });
  it('handles ties (shared rank) and an empty week', () => {
    const tie = rankEntries([row('a', 'Rafi', 120), row('b', 'Me', 120, true)]);
    expect(tie.map((x) => x.rank)).toEqual([1, 1]);
    expect(rankingLine(tie)).toBe("You're tied for #1 with Rafi");
    expect(rankingLine(rankEntries([row('a', 'Rafi', 0), row('b', 'Me', 0, true)]))).toMatch(/Nobody has studied/);
  });
  it('shows nothing without buddies', () => {
    expect(rankingLine(rankEntries([row('b', 'Me', 50, true)]))).toBeNull();
  });
});

describe('Friday-night week result', () => {
  const DHAKA = 'Asia/Dhaka';
  const at = (iso: string) => new Date(`${iso}+06:00`);
  const wrow = (over: Partial<WeeklyRow> = {}): WeeklyRow => ({
    uid: 'u1', ep: 'https://push.example/1', p256dh_key: 'k', auth_key: 'a', tz: DHAKA,
    enabled: true, buddy_live: true, buddy_joined: true, evening_reminder: true, forgotten_timer: true, weekly_result: true,
    evening_time: '19:00', sent_today: 0, last_ref_at: null,
    week_from: '2026-12-19', week_minutes: 31 * 60, week_rank: 2, week_people: 3, ahead_name: 'Rafi', ahead_gap: 40, weekly_sent: false,
    ...over,
  });

  it('writes "Week result: you were #2 with 31h"', () => {
    const m = weeklyResultMessage({ rank: 2, minutes: 31 * 60, people: 3, aheadName: 'Rafi', aheadGap: 40 });
    expect(m.title).toBe('Week result: you were #2 with 31h');
    expect(m.body).toContain('Rafi was 40m ahead');
  });

  it('plans one on Friday 21:00, never on other days, early, or twice', () => {
    const why = (over: Partial<WeeklyRow>, iso: string) => decideWeekly([wrow(over)], at(iso)).decisions[0].reason;
    expect(why({}, '2026-12-25T21:00:00')).toBe('planned'); // a Friday
    expect(why({}, '2026-12-24T21:00:00')).toBe('not_last_day');
    expect(why({}, '2026-12-25T19:30:00')).toBe('outside_window');
    expect(why({}, '2026-12-25T23:15:00')).toBe('outside_window');
    expect(why({ weekly_sent: true }, '2026-12-25T21:00:00')).toBe('already_sent');
    expect(why({ week_people: 1 }, '2026-12-25T21:00:00')).toBe('no_buddies');
    expect(weeklySkipReason({ now: at('2026-12-25T20:00:00'), timeZone: DHAKA, weekFrom: '2026-12-19', people: 2 })).toBeNull();
  });

  it('respects the switch, quiet hours and the daily cap when delivering', async () => {
    const sent: string[] = [];
    const deps = (now: Date): DispatchDeps => ({
      now,
      send: async (_s, p) => void sent.push(p.title),
      drop: async () => {},
      record: async () => {},
    });
    const go = async (over: Partial<WeeklyRow>, iso: string, planned = new Map<string, number>()) => {
      const now = at(iso);
      const [plan] = decideWeekly([wrow(over)], now, planned).plans;
      return plan ? deliver(plan.target, plan.type, plan.ref, plan.payload, deps(now)) : null;
    };
    expect((await go({}, '2026-12-25T21:00:00'))?.sent).toBe(1);
    expect(sent).toEqual(['Week result: you were #2 with 31h']);
    expect((await go({ weekly_result: false }, '2026-12-25T21:00:00'))?.skipped).toBe('type_off');
    expect((await go({ sent_today: 3 }, '2026-12-25T21:00:00'))?.skipped).toBe('daily_cap');
    // two other pushes planned in this same run already used the cap
    expect((await go({ sent_today: 1 }, '2026-12-25T21:00:00', new Map([['u1', 2]])))?.skipped).toBe('daily_cap');
    expect(DEFAULT_PREFS.weekly_result).toBe(true);
  });
});

// ------------------------------------------------------------------ real SQL
const sqlFile = (f: string) => readFileSync(fileURLToPath(new URL(`../../migrations/${f}`, import.meta.url)), 'utf8');
const m007 = sqlFile('007_push_notifications.sql')
  .replace(/^CREATE EXTENSION.*$/gm, '')
  .replace(/SELECT cron\.schedule\([\s\S]*?\$job\$\s*\);/, '');

const ME = '00000000-0000-0000-0000-0000000000a1';
const RAFI = '00000000-0000-0000-0000-0000000000a2';
const NILA = '00000000-0000-0000-0000-0000000000a3';
const STRANGER = '00000000-0000-0000-0000-0000000000a9';
const SECRET = 'test-secret';
const FROM = '2026-12-19';
const TO = '2026-12-25';

let db: PGlite;
async function asUser<T = Record<string, unknown>>(userId: string | null, query: string, params: unknown[] = [], role = 'authenticated'): Promise<T[]> {
  return db.transaction(async (tx) => {
    await tx.query(`SET LOCAL ROLE ${role}`);
    await tx.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [userId ?? '']);
    return (await tx.query<T>(query, params)).rows;
  });
}

describe('get_weekly_ranking (migration 009, real SQL)', () => {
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
    await db.exec(sqlFile('006_study_buddies.sql'));
    await db.exec(m007);
    await db.exec(sqlFile('008_cron_day_fix.sql'));
    await db.exec(sqlFile('009_weekly_ranking.sql'));
    await db.exec(sqlFile('009_weekly_ranking.sql')); // idempotent

    await db.exec(`
      INSERT INTO public.study_profiles (user_id, display_name, subjects, daily_target_minutes) VALUES
        ('${ME}', 'Zed', '{Physics}', 300), ('${RAFI}', 'Rafi', '{Math}', 300),
        ('${NILA}', 'Nila', '{Math}', 300), ('${STRANGER}', 'Stranger', '{Math}', 300);
      INSERT INTO public.category (id, name, user_id) VALUES
        (1, 'Physics', '${ME}'), (2, 'Math', '${RAFI}'), (3, 'Math', '${NILA}'), (4, 'Math', '${STRANGER}'),
        (5, 'Sleep', '${RAFI}');
      INSERT INTO public.loggedactivity (activity_name, start_time, end_time, user_id, category_id, effective_date) VALUES
        ('Physics', '08:00', '12:20', '${ME}', 1, '2026-12-20'),            -- 260
        ('Math',    '08:00', '13:00', '${RAFI}', 2, '2026-12-21'),          -- 300
        ('Sleep',   '00:00', '08:00', '${RAFI}', 5, '2026-12-21'),          -- not study: must not count
        ('Math',    '08:00', '09:40', '${NILA}', 3, '2026-12-22'),          -- 100
        ('Math',    '08:00', '20:00', '${NILA}', 3, '2026-12-18'),          -- the week before: out of range
        ('Math',    '08:00', '18:00', '${STRANGER}', 4, '2026-12-21');      -- not a buddy
    `);
    // Rafi and Nila are my buddies; the stranger is nobody's buddy.
    for (const other of [RAFI, NILA]) {
      const [{ create_buddy_invite: code }] = await asUser<{ create_buddy_invite: string }>(ME, 'select public.create_buddy_invite()');
      const [r] = await asUser<{ status: string }>(other, 'select * from public.accept_buddy_invite($1)', [code]);
      expect(r.status).toBe('connected');
    }
  });
  afterAll(async () => {
    await db?.close();
  });

  const ranking = (user: string, from = FROM, to = TO) =>
    asUser<{ buddy_id: string; display_name: string; minutes: number; is_me: boolean }>(user, 'select * from public.get_weekly_ranking($1::date, $2::date)', [from, to]);

  it('returns me + buddies, totals only, study minutes only, in order', async () => {
    const rows = await ranking(ME);
    expect(rows.map((r) => [r.display_name, r.minutes, r.is_me])).toEqual([
      ['Rafi', 300, false],
      ['Zed', 260, true],
      ['Nila', 100, false],
    ]);
    expect(Object.keys(rows[0]).sort()).toEqual(['buddy_id', 'display_name', 'is_me', 'minutes']);
  });

  it('never includes someone I am not connected to', async () => {
    expect((await ranking(ME)).some((r) => r.buddy_id === STRANGER)).toBe(false);
    const alone = await ranking(STRANGER);
    expect(alone).toHaveLength(1);
    expect(alone[0].is_me).toBe(true);
  });

  it('rejects anon, a missing login and a long range', async () => {
    await expect(asUser(null, 'select * from public.get_weekly_ranking($1::date, $2::date)', [FROM, TO], 'anon')).rejects.toThrow();
    await expect(asUser(null, 'select * from public.get_weekly_ranking($1::date, $2::date)', [FROM, TO])).rejects.toThrow(/not authenticated/);
    await expect(ranking(ME, '2026-01-01', '2026-12-31')).rejects.toThrow(/invalid range/);
  });

  it('internal helpers are not callable by signed-in users', async () => {
    await expect(asUser(ME, 'select * from public._weekly_totals($1::uuid, $2::date, $3::date)', [ME, FROM, TO])).rejects.toThrow();
  });

  it('cron_weekly_candidates: rank, gap and the person just above, on the last evening only', async () => {
    await db.exec(`
      INSERT INTO public.user_settings (user_id, timezone, day_start_hour, week_start_day) VALUES
        ('${ME}', 'UTC', 4, 6) ON CONFLICT (user_id) DO UPDATE SET timezone='UTC';
      INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ('${ME}', 'https://push.example/me', 'k', 'a');
    `);
    // The function reads now(): freeze it by choosing a week_start_day that makes TODAY the last day,
    // and a timezone where it is 21:00 right now.
    const [{ h }] = (await db.query<{ h: number }>(`select extract(hour from now() at time zone 'UTC')::int as h`)).rows;
    const offset = 21 - h; // hours to add so local time is 21:xx
    const tz = `Etc/GMT${offset > 0 ? '-' : '+'}${Math.abs(offset)}`;
    const [{ d }] = (await db.query<{ d: number }>(`select extract(dow from now() at time zone '${tz}')::int as d`)).rows;
    await db.exec(`UPDATE public.user_settings SET timezone = '${tz}', week_start_day = ${(d + 1) % 7} WHERE user_id = '${ME}'`);
    // Put the same data inside the current 7 days.
    await db.exec(`
      UPDATE public.loggedactivity SET effective_date = (now() at time zone '${tz}')::date - 1 WHERE user_id = '${ME}';
      UPDATE public.loggedactivity SET effective_date = (now() at time zone '${tz}')::date - 2 WHERE user_id = '${RAFI}';
      UPDATE public.loggedactivity SET effective_date = (now() at time zone '${tz}')::date - 3 WHERE user_id = '${NILA}' AND effective_date = '2026-12-22';
      UPDATE public.loggedactivity SET effective_date = (now() at time zone '${tz}')::date - 30 WHERE effective_date = '2026-12-18' OR user_id = '${STRANGER}';
    `);
    const rows = (await db.query<WeeklyRow>('select * from public.cron_weekly_candidates($1)', [SECRET])).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ week_minutes: 260, week_rank: 2, week_people: 3, ahead_name: 'Rafi', ahead_gap: 40, weekly_sent: false });
    await expect(db.query('select * from public.cron_weekly_candidates($1)', ['nope'])).rejects.toThrow();

    // Another weekday: not the last day, so no rows.
    await db.exec(`UPDATE public.user_settings SET week_start_day = ${(d + 3) % 7} WHERE user_id = '${ME}'`);
    expect((await db.query('select * from public.cron_weekly_candidates($1)', [SECRET])).rows).toHaveLength(0);
  });

  it('the log accepts the new types', async () => {
    await db.exec(`INSERT INTO public.notification_log (user_id, type, ref) VALUES ('${ME}', 'weekly_result', '2026-12-19')`);
    await expect(db.exec(`INSERT INTO public.notification_log (user_id, type, ref) VALUES ('${ME}', 'nonsense', '')`)).rejects.toThrow();
  });
});
