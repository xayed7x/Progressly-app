/**
 * Study Buddy privacy, tested against a REAL Postgres (PGlite, in-process WASM):
 * the actual migrations/006_study_buddies.sql is applied, with Supabase-like roles
 * (`authenticated`, `anon`), `auth.uid()` and the existing RLS-protected tables stubbed.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const MIGRATION = readFileSync(
  fileURLToPath(new URL('../../migrations/006_study_buddies.sql', import.meta.url)),
  'utf8'
);

const A = '00000000-0000-0000-0000-00000000000a';
const B = '00000000-0000-0000-0000-00000000000b';
const C = '00000000-0000-0000-0000-00000000000c'; // never connected to anyone
const DAY = '2026-03-10';
const SECRET = 'SECRET activity name: crying over chemistry';

let db: PGlite;

async function asUser<T = Record<string, unknown>>(
  userId: string | null,
  sql: string,
  params: unknown[] = [],
  role: 'authenticated' | 'anon' = 'authenticated'
): Promise<T[]> {
  return db.transaction(async (tx) => {
    await tx.query(`SET LOCAL ROLE ${role}`);
    await tx.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [userId ?? '']);
    const res = await tx.query<T>(sql, params);
    return res.rows;
  });
}

const summaries = (user: string, date = DAY) =>
  asUser<{ buddy_id: string; display_name: string; studied_minutes: number; target_minutes: number; is_live: boolean; live_subject: string | null; subjects_today: string[] }>(
    user,
    'select * from public.get_buddy_summaries($1::date)',
    [date]
  );

async function connect(inviter: string, acceptor: string) {
  const [{ create_buddy_invite: code }] = await asUser<{ create_buddy_invite: string }>(
    inviter,
    'select public.create_buddy_invite()'
  );
  const [res] = await asUser<{ status: string }>(acceptor, 'select * from public.accept_buddy_invite($1)', [code]);
  return res.status;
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
    GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated;

    -- Existing app tables (as in schema.sql) with the same "own rows only" RLS as migration 004.
    CREATE TABLE public.category (id serial PRIMARY KEY, name varchar NOT NULL, user_id varchar NOT NULL, color varchar NOT NULL DEFAULT '#fff');
    CREATE TABLE public.loggedactivity (id serial PRIMARY KEY, activity_name varchar NOT NULL, start_time time NOT NULL, end_time time NOT NULL,
      user_id varchar NOT NULL, category_id int REFERENCES public.category(id), effective_date date);
    CREATE TABLE public.user_sessions (id serial PRIMARY KEY, user_id varchar NOT NULL UNIQUE, current_effective_date date NOT NULL, active_timer jsonb);
    ALTER TABLE public.category ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.loggedactivity ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.user_sessions ENABLE ROW LEVEL SECURITY;
    CREATE POLICY own ON public.category FOR ALL TO authenticated USING (user_id = auth.uid()::text);
    CREATE POLICY own ON public.loggedactivity FOR ALL TO authenticated USING (user_id = auth.uid()::text);
    CREATE POLICY own ON public.user_sessions FOR ALL TO authenticated USING (user_id = auth.uid()::text);
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.category, public.loggedactivity, public.user_sessions TO authenticated;
  `);
  await db.exec(MIGRATION);

  // B studies Physics 2h (+ a Sleep block that must never count), A studies 30 min.
  await db.exec(`
    INSERT INTO public.study_profiles (user_id, display_name, subjects, daily_target_minutes) VALUES
      ('${A}', 'Ayesha', '{Physics}', 300),
      ('${B}', 'Bilal', '{Physics,Chemistry}', 600),
      ('${C}', 'Chris', '{Math}', 120);
    INSERT INTO public.category (id, name, user_id) VALUES (1,'Physics','${B}'), (2,'Sleep','${B}'), (3,'Physics','${A}');
    INSERT INTO public.loggedactivity (activity_name, start_time, end_time, user_id, category_id, effective_date) VALUES
      ('${SECRET}', '09:00', '11:00', '${B}', 1, '${DAY}'),
      ('night sleep', '23:00', '06:00', '${B}', 2, '${DAY}'),
      ('Physics', '10:00', '10:30', '${A}', 3, '${DAY}');
    INSERT INTO public.user_sessions (user_id, current_effective_date, active_timer) VALUES
      ('${B}', '${DAY}', jsonb_build_object('category_name','Physics','category_id','1','start_time', to_char(now() at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS"Z"')));
    INSERT INTO public.study_day_targets (user_id, target_date, minutes) VALUES ('${B}', '${DAY}', 480);
  `);
}, 60_000);

afterAll(async () => {
  await db?.close();
});

describe('buddy privacy', () => {
  it('a non-buddy sees no summaries at all', async () => {
    expect(await summaries(C)).toEqual([]);
    expect(await summaries(A)).toEqual([]); // A and B are not connected yet
  });

  it('accepting an invite creates ONE mutual connection that both sides see', async () => {
    expect(await connect(B, A)).toBe('connected');
    expect(await connect(B, A)).toBe('already');
    const [fromA] = await summaries(A);
    const [fromB] = await summaries(B);
    expect(fromA.buddy_id).toBe(B);
    expect(fromB.buddy_id).toBe(A);
    const rows = await db.query('select count(*)::int as n from public.buddy_connections');
    expect((rows.rows[0] as { n: number }).n).toBe(1);
  });

  it('buddies get totals, target, live status and subject names - nothing else', async () => {
    const [b] = await summaries(A);
    expect(Object.keys(b).sort()).toEqual(
      ['buddy_id', 'display_name', 'is_live', 'live_since', 'live_subject', 'room_ids', 'studied_minutes', 'subjects_today', 'target_minutes'].sort()
    );
    expect(b.display_name).toBe('Bilal');
    expect(b.studied_minutes).toBe(120); // Physics only; the 7h of Sleep is not "studied"
    expect(b.target_minutes).toBe(480); // per-day override beats the default 600
    expect(b.subjects_today).toEqual(['Physics']);
    expect(b.is_live).toBe(true);
    expect(b.live_subject).toBe('Physics');
    expect(JSON.stringify(b)).not.toContain('SECRET');
    expect(JSON.stringify(b)).not.toMatch(/sleep/i);
  });

  it('a buddy can NOT read the other person\'s tables directly', async () => {
    expect(await asUser(A, `select * from public.loggedactivity where user_id = '${B}'`)).toEqual([]);
    expect(await asUser(A, `select * from public.category where user_id = '${B}'`)).toEqual([]);
    expect(await asUser(A, `select * from public.user_sessions where user_id = '${B}'`)).toEqual([]);
    expect(await asUser(A, `select * from public.study_profiles where user_id = '${B}'`)).toEqual([]);
    expect(await asUser(A, `select * from public.study_day_targets where user_id = '${B}'`)).toEqual([]);
  });

  it('connections are only readable by the two people in them', async () => {
    expect(await asUser(C, 'select * from public.buddy_connections')).toEqual([]);
    expect((await asUser(A, 'select * from public.buddy_connections')).length).toBe(1);
  });

  it('nobody can forge a connection or an invite with a direct insert', async () => {
    await expect(asUser(C, `insert into public.buddy_connections (user_a, user_b) values ('${A}', '${C}')`)).rejects.toThrow();
    await expect(
      asUser(C, `insert into public.buddy_invites (code, inviter_id) values ('ABCDEF', '${C}')`)
    ).rejects.toThrow();
  });

  it('a stranger cannot delete someone else\'s connection', async () => {
    await asUser(C, `delete from public.buddy_connections`);
    expect((await asUser(A, 'select * from public.buddy_connections')).length).toBe(1);
  });

  it('anonymous callers cannot use any buddy function', async () => {
    await expect(asUser(null, 'select * from public.get_buddy_summaries($1::date)', [DAY], 'anon')).rejects.toThrow();
    await expect(asUser(null, 'select public.create_buddy_invite()', [], 'anon')).rejects.toThrow();
  });

  it('"show live status" off hides the live indicator but keeps totals', async () => {
    await db.exec(`update public.study_profiles set show_live_status = false where user_id = '${B}'`);
    const [b] = await summaries(A);
    expect(b.is_live).toBe(false);
    expect(b.live_subject).toBeNull();
    expect(b.studied_minutes).toBe(120);
    await db.exec(`update public.study_profiles set show_live_status = true where user_id = '${B}'`);
  });

  it('a non-study timer (e.g. Sleep) is never shown as live', async () => {
    await db.exec(`update public.user_sessions set active_timer = jsonb_set(active_timer, '{category_name}', '"Sleep"') where user_id = '${B}'`);
    const [b] = await summaries(A);
    expect(b.is_live).toBe(false);
    expect(b.live_subject).toBeNull();
    await db.exec(`update public.user_sessions set active_timer = jsonb_set(active_timer, '{category_name}', '"Physics"') where user_id = '${B}'`);
  });

  it('a stale timer (older than 12h) is not "live"', async () => {
    await db.exec(`update public.user_sessions set active_timer = jsonb_set(active_timer, '{start_time}', to_jsonb((now() - interval '20 hours')::text)) where user_id = '${B}'`);
    expect((await summaries(A))[0].is_live).toBe(false);
  });

  it('removing a buddy cuts access for both sides immediately', async () => {
    await asUser(A, `delete from public.buddy_connections where user_a = '${B}' or user_b = '${B}'`);
    expect(await summaries(A)).toEqual([]);
    expect(await summaries(B)).toEqual([]);
  });
});

describe('invites', () => {
  it('you cannot accept your own invite, and bad codes are rejected then throttled', async () => {
    const [{ create_buddy_invite: code }] = await asUser<{ create_buddy_invite: string }>(C, 'select public.create_buddy_invite()');
    expect(code).toMatch(/^[A-Z2-9]{6}$/);
    expect((await asUser<{ status: string }>(C, 'select * from public.accept_buddy_invite($1)', [code]))[0].status).toBe('self');

    for (let i = 0; i < 10; i++) {
      expect((await asUser<{ status: string }>(A, 'select * from public.accept_buddy_invite($1)', ['ZZZZZ' + i]))[0].status).toBe('invalid');
    }
    // 11th attempt is throttled - even with a VALID code.
    expect((await asUser<{ status: string }>(A, 'select * from public.accept_buddy_invite($1)', [code]))[0].status).toBe('rate_limited');
  });

  it('only the inviter can see their codes', async () => {
    expect((await asUser(C, 'select * from public.buddy_invites')).length).toBeGreaterThan(0);
    expect(await asUser(A, 'select * from public.buddy_invites where inviter_id <> auth.uid()')).toEqual([]);
    expect((await asUser(B, 'select * from public.buddy_invites')).every((r) => (r as { inviter_id: string }).inviter_id === B)).toBe(true);
  });
});

describe('study rooms (max 6)', () => {
  const users = Array.from({ length: 8 }, (_, i) => `00000000-0000-0000-0000-0000000001${String(i).padStart(2, '0')}`);
  let roomId: string;
  let code: string;

  it('the 7th person cannot join a full room; members see each other, outsiders see nobody', async () => {
    [{ create_study_room: roomId }] = await asUser<{ create_study_room: string }>(users[0], `select public.create_study_room('Exam crew')`);
    [{ create_buddy_invite: code }] = await asUser<{ create_buddy_invite: string }>(users[0], 'select public.create_buddy_invite($1::uuid)', [roomId]);

    const statuses: string[] = [];
    for (const u of users.slice(1, 7)) {
      statuses.push((await asUser<{ status: string }>(u, 'select * from public.accept_buddy_invite($1)', [code]))[0].status);
    }
    expect(statuses).toEqual(['room_joined', 'room_joined', 'room_joined', 'room_joined', 'room_joined', 'room_full']);

    expect((await summaries(users[1])).length).toBe(5); // 6 members (owner + 5): everyone but me
    expect(await summaries(users[6])).toEqual([]); // the one who was turned away
    expect(await summaries(users[7])).toEqual([]);
  });

  it('only members can create a room invite or read the room', async () => {
    await expect(asUser(users[7], 'select public.create_buddy_invite($1::uuid)', [roomId])).rejects.toThrow();
    expect(await asUser(users[7], 'select * from public.study_rooms')).toEqual([]);
    expect((await asUser(users[1], 'select * from public.study_rooms')).length).toBe(1);
  });

  it('leaving a room removes access', async () => {
    await asUser(users[1], 'select public.leave_study_room($1::uuid)', [roomId]);
    expect(await summaries(users[1])).toEqual([]);
  });
});
