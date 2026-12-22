/** Part 6: contact email, account deletion, data export, first-party analytics (real SQL on PGlite). */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { contactEmail, vapidSubject } from '@/lib/contact';
import { fakeCtx, fakeSupabase } from './helpers/fake-supabase';

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({}) }));

import { deleteMyAccount } from '@/server/account';

describe('contact email', () => {
  it('is empty until CONTACT_EMAIL is set, and VAPID subject follows it', () => {
    expect(contactEmail({})).toBeNull();
    expect(vapidSubject({})).toBeNull();
    expect(contactEmail({ CONTACT_EMAIL: 'not an email' })).toBeNull();
    expect(vapidSubject({ CONTACT_EMAIL: 'help@example.org' })).toBe('mailto:help@example.org');
    expect(vapidSubject({ CONTACT_EMAIL: 'help@example.org', VAPID_SUBJECT: 'https://example.org' })).toBe('https://example.org');
  });

  it('no personal address is hard-coded anywhere in the repository sources', () => {
    const root = path.resolve(__dirname, '..');
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        if (['node_modules', '.next', '.git', 'design-screenshots', 'tsconfig.tsbuildinfo'].includes(name) || name.startsWith('.env.local')) continue;
        const full = path.join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.(ts|tsx|md|json|mjs|sql|xml|txt|example)$/.test(name) || name === '.env.example') {
          if (new RegExp('aihrex' + 'legalintl', 'i').test(readFileSync(full, 'utf8')) ) hits.push(path.relative(root, full));
        }
      }
    };
    walk(root);
    walk(path.resolve(root, '../migrations'));
    expect(hits).toEqual([]);
  });
});

describe('deleteMyAccount (server)', () => {
  it('needs the word DELETE and never calls the database without it', async () => {
    const supabase = fakeSupabase();
    for (const body of [{}, { confirm: 'delete' }, { confirm: 'yes' }, null]) {
      await expect(deleteMyAccount(fakeCtx(supabase), body)).rejects.toMatchObject({ status: 400 });
    }
    expect(supabase.rpcCalls).not.toContain('delete_my_account');
  });
});

// ------------------------------------------------------------------ real SQL
const sqlFile = (f: string) => readFileSync(fileURLToPath(new URL(`../../migrations/${f}`, import.meta.url)), 'utf8');
const m007 = sqlFile('007_push_notifications.sql')
  .replace(/^CREATE EXTENSION.*$/gm, '')
  .replace(/SELECT cron\.schedule\([\s\S]*?\$job\$\s*\);/, '');

const ME = '00000000-0000-0000-0000-0000000000c1';
const FRIEND = '00000000-0000-0000-0000-0000000000c2';
const OTHER = '00000000-0000-0000-0000-0000000000c3';
const SECRET = 'test-secret';
let db: PGlite;

async function asUser<T = Record<string, unknown>>(userId: string | null, query: string, params: unknown[] = [], role = 'authenticated'): Promise<T[]> {
  return db.transaction(async (tx) => {
    await tx.query(`SET LOCAL ROLE ${role}`);
    await tx.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [userId ?? '']);
    return (await tx.query<T>(query, params)).rows;
  });
}
const count = async (table: string, col: string, id: string) =>
  Number((await db.query<{ n: string }>(`select count(*) n from public.${table} where ${col}::text = $1`, [id])).rows[0].n);

describe('migration 011 (real SQL)', () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
      CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN;
      GRANT USAGE ON SCHEMA public TO anon, authenticated;
      CREATE SCHEMA auth;
      CREATE TABLE auth.users (id uuid PRIMARY KEY, email text);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
        $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      GRANT USAGE ON SCHEMA auth TO anon, authenticated;
      CREATE SCHEMA vault;
      CREATE TABLE vault.decrypted_secrets (name text, decrypted_secret text);
      INSERT INTO vault.decrypted_secrets VALUES ('progressly_cron_secret', '${SECRET}');
      CREATE TABLE public.users (id varchar PRIMARY KEY, email varchar NOT NULL);
      CREATE TABLE public.category (id serial PRIMARY KEY, name varchar NOT NULL, user_id varchar NOT NULL, color varchar NOT NULL DEFAULT '#fff');
      CREATE TABLE public.challenges (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id varchar NOT NULL);
      CREATE TABLE public.daily_challenge_metrics (id serial PRIMARY KEY, challenge_id uuid NOT NULL REFERENCES public.challenges(id));
      CREATE TABLE public.loggedactivity (id serial PRIMARY KEY, activity_name varchar NOT NULL, start_time time NOT NULL, end_time time NOT NULL,
        user_id varchar NOT NULL, category_id int REFERENCES public.category(id), effective_date date, challenge_id uuid REFERENCES public.challenges(id));
      CREATE TABLE public.conversations (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL);
      CREATE TABLE public.messages (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), conversation_id uuid NOT NULL REFERENCES public.conversations(id), user_id uuid NOT NULL, content text);
      CREATE TABLE public.user_sessions (id serial PRIMARY KEY, user_id varchar NOT NULL UNIQUE, current_effective_date date NOT NULL,
        ended_at timestamp DEFAULT now(), active_timer jsonb);
    `);
    await db.exec(sqlFile('005_user_settings_and_chat_usage.sql'));
    await db.exec(sqlFile('006_study_buddies.sql'));
    await db.exec(m007);
    await db.exec(sqlFile('008_cron_day_fix.sql'));
    await db.exec(sqlFile('009_weekly_ranking.sql'));
    await db.exec(sqlFile('010_ai.sql'));
    await db.exec(sqlFile('011_privacy_analytics.sql'));
    await db.exec(sqlFile('011_privacy_analytics.sql')); // idempotent

    await db.exec(`
      INSERT INTO auth.users VALUES ('${ME}', 'me@example.test'), ('${FRIEND}', 'f@example.test'), ('${OTHER}', 'o@example.test');
      INSERT INTO public.users VALUES ('${ME}', 'me@example.test'), ('${FRIEND}', 'f@example.test'), ('${OTHER}', 'o@example.test');
      INSERT INTO public.study_profiles (user_id, display_name, subjects, daily_target_minutes) VALUES
        ('${ME}', 'Me', '{Physics}', 300), ('${FRIEND}', 'Friend', '{Math}', 300), ('${OTHER}', 'Other', '{Math}', 300);
      INSERT INTO public.user_settings (user_id, timezone) VALUES ('${ME}', 'UTC'), ('${FRIEND}', 'UTC');
      INSERT INTO public.category (id, name, user_id) VALUES (1, 'Physics', '${ME}'), (2, 'Math', '${FRIEND}'), (3, 'Sleep', '${ME}');
      INSERT INTO public.challenges (id, user_id) VALUES ('00000000-0000-0000-0000-00000000aaa1', '${ME}'), ('00000000-0000-0000-0000-00000000aaa2', '${FRIEND}');
      INSERT INTO public.daily_challenge_metrics (challenge_id) VALUES ('00000000-0000-0000-0000-00000000aaa1'), ('00000000-0000-0000-0000-00000000aaa2');
      INSERT INTO public.loggedactivity (activity_name, start_time, end_time, user_id, category_id, effective_date, challenge_id) VALUES
        ('Physics', '08:00', '09:00', '${ME}', 1, '2026-12-20', '00000000-0000-0000-0000-00000000aaa1'),
        ('Sleep',   '00:00', '08:00', '${ME}', 3, '2026-12-20', NULL),
        ('Math',    '08:00', '09:00', '${FRIEND}', 2, '2026-12-20', '00000000-0000-0000-0000-00000000aaa2');
      INSERT INTO public.user_sessions (user_id, current_effective_date) VALUES ('${ME}', '2026-12-20'), ('${FRIEND}', '2026-12-20');
      INSERT INTO public.conversations (id, user_id) VALUES ('00000000-0000-0000-0000-00000000bbb1', '${ME}');
      INSERT INTO public.messages (conversation_id, user_id, content) VALUES ('00000000-0000-0000-0000-00000000bbb1', '${ME}', 'hi');
      INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ('${ME}', 'https://push.example/me', 'k', 'a'), ('${FRIEND}', 'https://push.example/f', 'k', 'a');
      INSERT INTO public.notification_prefs (user_id) VALUES ('${ME}');
      INSERT INTO public.notification_log (user_id, type, ref) VALUES ('${ME}', 'evening_reminder', 'x');
      INSERT INTO public.study_rooms (id, name, owner_id) VALUES ('00000000-0000-0000-0000-00000000ccc1', 'Mine', '${ME}'), ('00000000-0000-0000-0000-00000000ccc2', 'Theirs', '${FRIEND}');
      INSERT INTO public.study_room_members (room_id, user_id) VALUES
        ('00000000-0000-0000-0000-00000000ccc1', '${ME}'), ('00000000-0000-0000-0000-00000000ccc1', '${OTHER}'),
        ('00000000-0000-0000-0000-00000000ccc2', '${FRIEND}'), ('00000000-0000-0000-0000-00000000ccc2', '${ME}');
    `);
    const [{ create_buddy_invite: code }] = await asUser<{ create_buddy_invite: string }>(FRIEND, 'select public.create_buddy_invite()');
    expect((await asUser<{ status: string }>(ME, 'select * from public.accept_buddy_invite($1)', [code]))[0].status).toBe('connected');
    (globalThis as { __code?: string }).__code = code;
  });
  afterAll(async () => {
    await db?.close();
  });

  const record = (user: string, name: string, props: unknown = {}) =>
    asUser(user, 'select public.record_event($1, $2::jsonb)', [name, JSON.stringify(props)]);
  const events = (user: string) => db.query<{ name: string; props: Record<string, unknown> }>('select name, props from public.app_events where user_id = $1 order by id', [user]).then((r) => r.rows);

  it('record_event keeps only known names and small, whitelisted props', async () => {
    await record(ME, 'app_open', { email: 'me@example.test', note: 'secret' });
    await record(ME, 'session_completed', { minutes: 45, subject: 'Physics', note: 'secret' });
    await record(ME, 'session_completed', { minutes: 'lots' });
    await record(ME, 'notification_opened', { type: 'evening_reminder', extra: 1 });
    await record(ME, 'plan_created', { source: 'ai' });
    await record(ME, 'definitely_not_an_event');
    const rows = await events(ME);
    expect(rows.map((r) => r.name)).toEqual(['app_open', 'session_completed', 'session_completed', 'notification_opened', 'plan_created']);
    expect(rows.map((r) => r.props)).toEqual([{}, { minutes: 45 }, {}, { type: 'evening_reminder' }, { source: 'ai' }]);
    await expect(asUser(null, 'select public.record_event($1)', ['app_open'])).rejects.toThrow(/not authenticated/);
    await expect(asUser(null, 'select public.record_event($1)', ['app_open'], 'anon')).rejects.toThrow();
  });

  it('events cannot be written or changed directly, and others\' events cannot be read', async () => {
    await expect(asUser(ME, `insert into public.app_events (user_id, name) values ('${ME}', 'app_open')`)).rejects.toThrow();
    await expect(asUser(ME, `update public.app_events set name = 'app_open'`)).rejects.toThrow();
    await record(OTHER, 'app_open');
    const seen = await asUser<{ user_id: string }>(ME, 'select user_id from public.app_events');
    expect(new Set(seen.map((r) => r.user_id))).toEqual(new Set([ME]));
  });

  it('invite_accepted stores the INVITER (never the code) and only for a real connection', async () => {
    const code = (globalThis as { __code?: string }).__code!;
    await record(ME, 'invite_accepted', { code });
    await record(OTHER, 'invite_accepted', { code }); // not connected to the inviter: ignored
    await record(ME, 'invite_accepted', { code: 'ZZZZZZ' }); // unknown code: ignored
    expect((await events(ME)).filter((e) => e.name === 'invite_accepted')).toEqual([{ name: 'invite_accepted', props: { inviter: FRIEND } }]);
    expect((await events(OTHER)).filter((e) => e.name === 'invite_accepted')).toHaveLength(0);
    await record(FRIEND, 'invite_created');
  });

  it('operator views work and are not readable by signed-in users', async () => {
    const dau = (await db.query<{ dau: string }>('select * from public.analytics_dau')).rows;
    expect(Number(dau[0].dau)).toBe(2); // ME and OTHER opened today
    const spa = (await db.query<{ active_users: string; sessions: string; sessions_per_active_user: string }>('select * from public.analytics_sessions_per_active_user')).rows[0];
    expect(Number(spa.active_users)).toBe(2);
    expect(Number(spa.sessions)).toBe(2);
    expect(Number(spa.sessions_per_active_user)).toBe(1);
    const ret = (await db.query<{ users: string; d1_pct: string | null; d7_pct: string | null }>('select * from public.analytics_retention')).rows[0];
    expect(Number(ret.users)).toBe(2);
    expect(ret.d1_pct).toBeNull(); // cohort is today: D1 is not known yet
    const inv = (await db.query<{ inviter: string; invites_created: number; invites_accepted: number }>('select * from public.analytics_invites_per_inviter')).rows;
    expect(inv).toEqual([{ inviter: FRIEND, invites_created: 1, invites_accepted: 1 }]);
    await expect(asUser(ME, 'select * from public.analytics_dau')).rejects.toThrow();
    await expect(asUser(null, 'select * from public.analytics_retention', [], 'anon')).rejects.toThrow();
  });

  it('retention is computed from the first open', async () => {
    await db.exec(`
      INSERT INTO public.app_events (user_id, name, created_at) VALUES
        ('${FRIEND}', 'app_open', now() - interval '9 days'), ('${FRIEND}', 'app_open', now() - interval '8 days'),
        ('${FRIEND}', 'app_open', now() - interval '2 days'),
        ('${OTHER}', 'app_open', now() - interval '9 days');
    `);
    const rows = (await db.query<{ cohort_day: string; users: string; d1_pct: string | null; d7_pct: string | null; d30_pct: string | null }>('select * from public.analytics_retention order by cohort_day')).rows;
    const old = rows[0]; // both FRIEND and OTHER first opened 9 days ago
    expect(Number(old.users)).toBe(2);
    expect(Number(old.d1_pct)).toBe(50); // FRIEND came back the next day, OTHER did not
    expect(Number(old.d7_pct)).toBe(50); // FRIEND also opened it exactly 7 days after their first open
    expect(old.d30_pct).toBeNull();
  });

  it('delete_my_account removes everything of the caller, and nothing of anyone else', async () => {
    const mine = async () => ({
      logged: await count('loggedactivity', 'user_id', ME),
      cats: await count('category', 'user_id', ME),
      challenges: await count('challenges', 'user_id', ME),
      metrics: Number((await db.query<{ n: string }>(`select count(*) n from public.daily_challenge_metrics where challenge_id = '00000000-0000-0000-0000-00000000aaa1'`)).rows[0].n),
      sessions: await count('user_sessions', 'user_id', ME),
      settings: await count('user_settings', 'user_id', ME),
      profile: await count('study_profiles', 'user_id', ME),
      messages: await count('messages', 'user_id', ME),
      convs: await count('conversations', 'user_id', ME),
      subs: await count('push_subscriptions', 'user_id', ME),
      prefs: await count('notification_prefs', 'user_id', ME),
      log: await count('notification_log', 'user_id', ME),
      usage: await count('chat_usage', 'user_id', ME) + (await count('ai_usage', 'user_id', ME)),
      events: await count('app_events', 'user_id', ME),
      rooms: await count('study_rooms', 'owner_id', ME),
      members: await count('study_room_members', 'user_id', ME),
      connections: await count('buddy_connections', 'user_a', ME) + (await count('buddy_connections', 'user_b', ME)),
      invites: await count('buddy_invites', 'inviter_id', ME),
      publicUser: await count('users', 'id', ME),
      login: await count('users', 'id', ME) + Number((await db.query<{ n: string }>(`select count(*) n from auth.users where id = '${ME}'`)).rows[0].n),
    });
    await asUser(ME, `select public.consume_chat_message()`);
    await asUser(ME, `select * from public.consume_plan_request()`);
    await db.exec(`INSERT INTO public.buddy_invites (code, inviter_id) VALUES ('ABC234', '${ME}')`);
    const before = await mine();
    expect(Object.values(before).every((n) => n > 0)).toBe(true); // the test really has data in every table

    const friendBefore = {
      logged: await count('loggedactivity', 'user_id', FRIEND),
      profile: await count('study_profiles', 'user_id', FRIEND),
      subs: await count('push_subscriptions', 'user_id', FRIEND),
      themRoom: await count('study_rooms', 'owner_id', FRIEND),
      themMembers: Number((await db.query<{ n: string }>(`select count(*) n from public.study_room_members where room_id = '00000000-0000-0000-0000-00000000ccc2'`)).rows[0].n),
    };
    await asUser(ME, 'select public.delete_my_account()');
    expect(Object.values(await mine()).every((n) => n === 0)).toBe(true);

    // The other people are untouched; their room lost only me.
    expect(await count('loggedactivity', 'user_id', FRIEND)).toBe(friendBefore.logged);
    expect(await count('study_profiles', 'user_id', FRIEND)).toBe(friendBefore.profile);
    expect(await count('push_subscriptions', 'user_id', FRIEND)).toBe(friendBefore.subs);
    expect(await count('study_rooms', 'owner_id', FRIEND)).toBe(friendBefore.themRoom);
    expect(Number((await db.query<{ n: string }>(`select count(*) n from public.study_room_members where room_id = '00000000-0000-0000-0000-00000000ccc2'`)).rows[0].n)).toBe(friendBefore.themMembers - 1);
    expect(await count('study_profiles', 'user_id', OTHER)).toBe(1);
    // events that pointed at me are gone too
    expect((await db.query(`select 1 from public.app_events where props ->> 'inviter' = '${ME}'`)).rows).toHaveLength(0);
  });

  it('delete_my_account is only for signed-in people and takes no argument', async () => {
    await expect(asUser(null, 'select public.delete_my_account()', [], 'anon')).rejects.toThrow();
    await expect(asUser(null, 'select public.delete_my_account()')).rejects.toThrow(/not authenticated/);
    await expect(asUser(FRIEND, `select public.delete_my_account('${OTHER}')`)).rejects.toThrow();
    await expect(asUser(FRIEND, `select public._delete_rows('category', 'user_id', '${OTHER}')`)).rejects.toThrow();
    expect(await count('study_profiles', 'user_id', FRIEND)).toBe(1);
  });
});
