/**
 * A tiny in-memory stand-in for Supabase (auth + PostgREST + a few RPCs), so the real app can run
 * locally and be screenshotted without any account. NOT for production. Used by run.mjs.
 *
 *   node scripts/screenshots/mock-supabase.mjs [scenario]     scenario: full (default) | empty
 */
import http from 'node:http';

export const USER_ID = '00000000-0000-0000-0000-000000000001';
export const TZ = 'Asia/Dhaka';
const PORT = Number(process.env.MOCK_SUPABASE_PORT ?? 54321);

const dayMs = 86_400_000;
const ymd = (d) => d.toISOString().slice(0, 10);
function localToday(tz = TZ, shiftHours = 4) {
  const shifted = new Date(Date.now() - shiftHours * 3_600_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(shifted);
}
const addDays = (s, n) => ymd(new Date(Date.parse(`${s}T00:00:00Z`) + n * dayMs));

function seed(scenario) {
  const today = localToday();
  const t = {};
  t.user_settings = [{ user_id: USER_ID, timezone: TZ, day_start_hour: 4, week_start_day: 6 }];
  t.category = [];
  t.loggedactivity = [];
  t.study_profiles = [];
  t.study_day_targets = [];
  t.challenges = [];
  t.daily_challenge_metrics = [];
  t.user_sessions = [{ id: 1, user_id: USER_ID, current_effective_date: today, ended_at: null, active_timer: null }];
  t.notification_prefs = [];
  t.push_subscriptions = [];
  t.conversations = [];
  t.messages = [];
  t.activity_presets = [];
  t.buddy_connections = [];
  t.buddy_invites = [];
  t.chat_usage = [];
  if (scenario === 'empty') return { t, today };

  const subjects = [
    ['Physics', '#4ECDC4'],
    ['Chemistry', '#BB8FCE'],
    ['Math', '#F7DC6F'],
    ['Biology', '#52B788'],
  ];
  subjects.forEach(([name, color], i) => t.category.push({ id: i + 1, name, color, user_id: USER_ID }));
  // Old life-logging rows that must never show up anywhere:
  t.category.push({ id: 5, name: 'Sleep', color: '#4f46e5', user_id: USER_ID }, { id: 6, name: 'Work', color: '#3b82f6', user_id: USER_ID });
  t.study_profiles.push({
    user_id: USER_ID,
    display_name: 'Zayed Hamid',
    subjects: subjects.map((s) => s[0]),
    daily_target_minutes: 360,
    exam_date: addDays(today, 64),
    show_live_status: true,
  });
  const start = addDays(today, -37);
  const hhmm = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}:00`;
  let id = 1;
  let rng = 7;
  const rand = () => ((rng = (rng * 9301 + 49297) % 233280) / 233280);
  const pctByDate = {};
  for (let d = -59; d <= 0; d++) {
    const date = addDays(today, d);
    const skip = d < -3 && rand() < 0.2;
    let total = 0;
    if (!skip) {
      const n = d === 0 ? 1 : 1 + Math.floor(rand() * 3);
      let cursor = 9 * 60;
      for (let k = 0; k < n; k++) {
        const len = d === 0 ? 26 : 45 + Math.floor(rand() * 120);
        const cat = 1 + Math.floor(rand() * 4);
        t.loggedactivity.push({
          id: id++, activity_name: subjects[cat - 1][0], start_time: hhmm(cursor), end_time: hhmm(cursor + len),
          activity_date: `${date}T05:00:00`, effective_date: date, user_id: USER_ID, category_id: cat,
        });
        total += len;
        cursor += len + 60;
      }
    }
    // Non-study rows that must stay invisible:
    t.loggedactivity.push({ id: id++, activity_name: 'Sleep', start_time: '23:00:00', end_time: '06:30:00', activity_date: `${date}T05:00:00`, effective_date: date, user_id: USER_ID, category_id: 5 });
    t.loggedactivity.push({ id: id++, activity_name: 'Work', start_time: '12:00:00', end_time: '13:00:00', activity_date: `${date}T05:00:00`, effective_date: date, user_id: USER_ID, category_id: 6 });
    if (date >= start && total > 0) pctByDate[date] = Math.min(100, Math.round((total / 360) * 100));
  }
  const cid = '11111111-1111-4111-8111-111111111111';
  t.challenges.push({
    id: cid, user_id: USER_ID, name: '100-day study sprint', start_date: start, end_date: addDays(start, 99), duration_days: 100,
    status: 'active',
    commitments: [{ id: 'study-target', habit: 'Study', target: 6, unit: 'hours', frequency: 'daily', category: 'Study', matchCategories: ['Study', 'Skill Development', ...subjects.map((s) => s[0])] }],
    identity_statement: null, why_statement: null, obstacle_prediction: null, success_threshold: 70,
    created_at: `${start}T04:00:00Z`, updated_at: `${start}T04:00:00Z`,
  });
  let mid = 1;
  for (const [date, pct] of Object.entries(pctByDate)) {
    t.daily_challenge_metrics.push({
      id: mid++, challenge_id: cid, date, day_number: 1 + Math.round((Date.parse(date) - Date.parse(start)) / dayMs),
      commitments_status: { 'study-target': { target: 6, actual: Math.round((pct / 100) * 6 * 10) / 10, unit: 'hours', completion_pct: pct, status: pct >= 100 ? 'completed' : 'in_progress' } },
      overall_completion_pct: pct, consistency_score: pct >= 70 ? 100 : 0, diligence_score: pct,
      cumulative_consistency_rate: 70, cumulative_diligence_rate: 72, consecutive_completion_streak: 3, days_since_last_miss: 3,
      is_recovery_day: false, day_of_week: 'Monday', mood: null, energy_level: null, notes: null, created_at: `${date}T20:00:00Z`, updated_at: `${date}T20:00:00Z`,
    });
  }
  t.notification_prefs.push({ user_id: USER_ID, enabled: true, buddy_live: true, buddy_joined: true, evening_reminder: true, forgotten_timer: true, evening_time: '19:00:00' });
  return { t, today };
}

const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
export function fakeJwt() {
  return `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u({ sub: USER_ID, role: 'authenticated', aud: 'authenticated', email: 'zayed@example.test', exp: Math.floor(Date.now() / 1000) + 86_400 * 30 })}.mock`;
}
const user = () => ({
  id: USER_ID, aud: 'authenticated', role: 'authenticated', email: 'zayed@example.test', created_at: '2026-01-01T00:00:00Z',
  app_metadata: { provider: 'google' }, user_metadata: { full_name: 'Zayed Hamid' },
});
export function sessionCookieValue() {
  const exp = Math.floor(Date.now() / 1000) + 86_400 * 30;
  return 'base64-' + Buffer.from(JSON.stringify({ access_token: fakeJwt(), refresh_token: 'mock', token_type: 'bearer', expires_in: 86_400 * 30, expires_at: exp, user: user() })).toString('base64url');
}

function cmp(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
function colValue(row, col) {
  if (col.includes('->>')) { const [c, k] = col.split('->>'); return row[c]?.[k] ?? null; }
  return row[col];
}
function matches(row, col, expr) {
  const dot = expr.indexOf('.');
  let op = expr.slice(0, dot);
  let val = expr.slice(dot + 1);
  let neg = false;
  if (op === 'not') { neg = true; const d2 = val.indexOf('.'); op = val.slice(0, d2); val = val.slice(d2 + 1); }
  const v = colValue(row, col);
  let ok;
  if (op === 'eq') ok = String(v) === val;
  else if (op === 'neq') ok = String(v) !== val;
  else if (op === 'gt') ok = v != null && cmp(String(v), val) > 0;
  else if (op === 'gte') ok = v != null && cmp(String(v), val) >= 0;
  else if (op === 'lt') ok = v != null && cmp(String(v), val) < 0;
  else if (op === 'lte') ok = v != null && cmp(String(v), val) <= 0;
  else if (op === 'in') ok = val.replace(/^\(|\)$/g, '').split(',').includes(String(v));
  else if (op === 'is') ok = val === 'null' ? v == null : String(v) === val;
  else if (op === 'ilike') ok = new RegExp('^' + val.replace(/%/g, '.*') + '$', 'i').test(String(v ?? ''));
  else ok = true;
  return neg ? !ok : ok;
}

export function startMock(scenario = 'full') {
  const db = seed(scenario).t;
  const reset = (next) => {
    for (const k of Object.keys(db)) delete db[k];
    Object.assign(db, seed(next).t);
    state.scenario = next;
  };
  const calls = [];
  const state = { scenario };
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks).toString('utf8');
    const body = raw ? JSON.parse(raw) : null;
    const send = (status, data, headers = {}) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', ...headers });
      res.end(data === undefined ? '' : JSON.stringify(data));
    };
    if (req.method === 'OPTIONS') return send(204);
    const p = url.pathname;
    calls.push(`${req.method} ${p}`);

    if (p === '/auth/v1/user') return send(200, user());
    if (p === '/auth/v1/token') return send(200, { access_token: fakeJwt(), refresh_token: 'mock', token_type: 'bearer', expires_in: 86_400 * 30, expires_at: Math.floor(Date.now() / 1000) + 86_400 * 30, user: user() });
    if (p === '/auth/v1/logout') return send(204);

    if (p.startsWith('/rest/v1/rpc/')) {
      const fn = p.slice('/rest/v1/rpc/'.length);
      if (fn === 'get_buddy_summaries') {
        return send(200, state.scenario === 'empty' ? [] : [
          { buddy_id: 'b1', display_name: 'Rafi', studied_minutes: 252, target_minutes: 420, is_live: true, live_subject: 'Physics', live_since: new Date(Date.now() - 41 * 60_000).toISOString(), subjects_today: ['Physics', 'Math'], room_ids: [] },
          { buddy_id: 'b2', display_name: 'Nila', studied_minutes: 118, target_minutes: 300, is_live: false, live_subject: null, live_since: null, subjects_today: ['Chemistry'], room_ids: [] },
          { buddy_id: 'b3', display_name: 'Tania', studied_minutes: 0, target_minutes: 240, is_live: false, live_subject: null, live_since: null, subjects_today: [], room_ids: [] },
          { buddy_id: 'b4', display_name: 'Sumaiya Rahman', studied_minutes: 640, target_minutes: 600, is_live: false, live_subject: null, live_since: null, subjects_today: ['Biology'], room_ids: [] },
          { buddy_id: 'b5', display_name: 'Arif', studied_minutes: 30, target_minutes: 0, is_live: false, live_subject: null, live_since: null, subjects_today: [], room_ids: [] },
          { buddy_id: 'b6', display_name: 'Mehedi Hasan Chowdhury', studied_minutes: 75, target_minutes: 180, is_live: true, live_subject: 'Higher Mathematics', live_since: new Date(Date.now() - 12 * 60_000).toISOString(), subjects_today: [], room_ids: [] },
        ].slice(0, Number(process.env.MOCK_BUDDIES ?? 3)));
      }
      if (fn === 'get_weekly_ranking') {
        return send(200, state.scenario === 'empty' ? [] : [
          { buddy_id: 'b1', display_name: 'Rafi', minutes: 1860, is_me: false },
          { buddy_id: USER_ID, display_name: 'Zayed', minutes: 1820, is_me: true },
          { buddy_id: 'b2', display_name: 'Nila', minutes: 900, is_me: false },
          { buddy_id: 'b3', display_name: 'Tania', minutes: 0, is_me: false },
        ]);
      }
      if (fn === 'get_my_study_rooms') return send(200, []);
      if (fn === 'create_buddy_invite') return send(200, 'ABC234');
      if (fn === 'peek_buddy_invite') return send(200, [{ valid: true, inviter_name: 'Rafi', room_name: null }]);
      if (fn === 'consume_chat_message') return send(200, [{ allowed: true, remaining: 14 }]);
      if (fn === 'push_targets') return send(200, []);
      return send(200, null);
    }

    if (p.startsWith('/rest/v1/')) {
      const table = p.slice('/rest/v1/'.length);
      const rows = (db[table] ??= []);
      const sp = url.searchParams;
      const filters = [...sp.entries()].filter(([k]) => !['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(k) && k !== 'or' && k !== 'and');
      const apply = (list) => list.filter((r) => filters.every(([k, e]) => matches(r, k, e)));
      const prefer = req.headers.prefer ?? '';
      const wantsObject = (req.headers.accept ?? '').includes('vnd.pgrst.object');
      const ret = (list, status = 200) => {
        if (wantsObject) {
          if (list.length !== 1) return send(406, { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' });
          return send(status, list[0]);
        }
        return send(status, list);
      };
      if (req.method === 'GET' || req.method === 'HEAD') {
        let out = apply(rows);
        const order = sp.get('order');
        if (order) {
          const keys = order.split(',').map((o) => { const [c, d] = o.split('.'); return [c, d === 'desc' ? -1 : 1]; });
          out = [...out].sort((a, b) => { for (const [c, d] of keys) { const x = colValue(a, c), y = colValue(b, c); if (x !== y) return (x == null ? -1 : y == null ? 1 : cmp(String(x), String(y))) * d; } return 0; });
        }
        const range = (req.headers.range ?? '').match(/^(\d+)-(\d+)$/);
        if (range) out = out.slice(Number(range[1]), Number(range[2]) + 1);
        if (sp.get('offset')) out = out.slice(Number(sp.get('offset')));
        if (sp.get('limit')) out = out.slice(0, Number(sp.get('limit')));
        const sel = sp.get('select');
        if (sel && sel !== '*' && !sel.includes('(')) {
          const cols = sel.split(',').map((c) => c.trim());
          out = out.map((r) => Object.fromEntries(cols.map((c) => [c, r[c]])));
        }
        return ret(out);
      }
      if (req.method === 'POST') {
        const items = Array.isArray(body) ? body : [body];
        const conflict = (sp.get('on_conflict') ?? '').split(',').filter(Boolean);
        const out = [];
        for (const item of items) {
          const keyCols = conflict.length ? conflict : table === 'user_settings' || table === 'study_profiles' || table === 'notification_prefs' ? ['user_id'] : [];
          const existing = prefer.includes('merge-duplicates') && keyCols.length ? rows.find((r) => keyCols.every((c) => r[c] === item[c])) : null;
          if (existing) { Object.assign(existing, item); out.push(existing); continue; }
          const row = { ...item };
          if (row.id === undefined && ['category', 'loggedactivity', 'user_sessions', 'daily_challenge_metrics'].includes(table)) row.id = Math.max(0, ...rows.map((r) => Number(r.id) || 0)) + 1;
          if (table === 'loggedactivity') row.activity_date ??= new Date().toISOString();
          rows.push(row);
          out.push(row);
        }
        return prefer.includes('return=representation') || wantsObject ? ret(out, 201) : send(201);
      }
      if (req.method === 'PATCH') {
        const hit = apply(rows);
        hit.forEach((r) => Object.assign(r, body));
        return prefer.includes('return=representation') ? ret(hit) : send(204);
      }
      if (req.method === 'DELETE') {
        const hit = new Set(apply(rows));
        db[table] = rows.filter((r) => !hit.has(r));
        return prefer.includes('return=representation') ? ret([...hit]) : send(204);
      }
    }
    return send(404, { message: 'not mocked', path: p });
  });
  return new Promise((resolve) => server.listen(PORT, () => resolve({ server, db, calls, state, reset, port: PORT, close: () => server.close() })));
}

if (process.argv[1]?.endsWith('mock-supabase.mjs')) {
  startMock(process.argv[2] ?? 'full').then((m) => console.log(`mock supabase on :${m.port}`));
}
