/**
 * Screenshots every screen at 375px and 1280px, light and dark, against a mock Supabase.
 *
 *   npm i --no-save playwright && npx playwright install chromium     (once; not a project dependency)
 *   node scripts/screenshots/run.mjs [--no-build] [--only=dashboard,settings]
 *
 * Output: ../design-screenshots/*.png (gitignored) and ../design-screenshots/report.json
 */
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { chromium } from 'playwright';
import { startMock, sessionCookieValue, TZ } from './mock-supabase.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const outDir = path.resolve(root, '../design-screenshots');
mkdirSync(outDir, { recursive: true });
const args = process.argv.slice(2);
const only = (args.find((a) => a.startsWith('--only=')) ?? '').slice(7).split(',').filter(Boolean);
const PORT = process.env.SHOT_PORT ?? '3100';
const APP = `http://localhost:${PORT}`;
const env = {
  ...process.env,
  NEXT_PUBLIC_SUPABASE_URL: 'http://localhost:54321',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'mock-anon-key',
  NEXT_PUBLIC_COACH_ENABLED: 'true',
};

if (!args.includes('--no-build')) {
  console.log('building with mock env...');
  const b = spawnSync('npx', ['next', 'build'], { cwd: root, env, stdio: 'inherit', shell: true });
  if (b.status !== 0) process.exit(b.status ?? 1);
}
const mock = await startMock('full');
const next = spawn('npx', ['next', 'start', '-p', PORT], { cwd: root, env, shell: true, stdio: 'ignore' });
for (let i = 0; i < 60; i++) {
  try { if ((await fetch(APP + '/login')).status < 500) break; } catch { /* not up yet */ }
  await new Promise((r) => setTimeout(r, 1000));
}

const browser = await chromium.launch();
const report = [];
const VIEWPORTS = [{ name: '375', width: 375, height: 812 }, { name: '1280', width: 1280, height: 800 }];

async function shoot(name, { authed = true, path: urlPath, scenario = 'full', prepare, after }) {
  if (only.length && !only.some((o) => name.startsWith(o))) return;
  mock.reset(scenario);
  prepare?.(mock);
  for (const theme of ['light', 'dark']) {
    for (const vp of VIEWPORTS) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, timezoneId: TZ, colorScheme: theme, deviceScaleFactor: 1 });
      await ctx.addInitScript((t) => { try { localStorage.setItem('progressly_theme', t); localStorage.setItem('progressly_push_dismissed', '1'); } catch {} }, theme);
      if (authed) await ctx.addCookies([{ name: 'sb-localhost-auth-token', value: sessionCookieValue(), domain: 'localhost', path: '/' }]);
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
      page.on('response', (r) => r.status() >= 400 && errors.push(`http ${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`));
      page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text().slice(0, 200)}`));
      try {
        await page.goto(APP + urlPath, { waitUntil: 'load', timeout: 45_000 });
        await page.waitForTimeout(2500);
        if (after) await after(page);
        const overflow = await page.evaluate(() => {
          const w = document.documentElement.clientWidth;
          const bad = [];
          for (const el of document.querySelectorAll('body *')) {
            const r = el.getBoundingClientRect();
            if (r.width > 0 && (r.right > w + 1 || r.left < -1) && getComputedStyle(el).position !== 'fixed') {
              let p = el.parentElement, scrolls = false;
              while (p) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden') { scrolls = true; break; } p = p.parentElement; }
              if (!scrolls) bad.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 50)} (${Math.round(r.left)}..${Math.round(r.right)})`);
            }
          }
          return { pageScrollsX: document.documentElement.scrollWidth > document.documentElement.clientWidth, elements: bad.slice(0, 5) };
        });
        const file = `${name}-${vp.name}-${theme}.png`;
        await page.screenshot({ path: path.join(outDir, file), fullPage: true });
        report.push({ file, overflow, errors: errors.slice(0, 5) });
        console.log(`ok ${file}${overflow.pageScrollsX ? '  OVERFLOW-X' : ''}${errors.length ? '  errors:' + errors.length : ''}`);
      } catch (e) {
        report.push({ file: `${name}-${vp.name}-${theme}`, failed: String(e).slice(0, 300) });
        console.log(`FAIL ${name} ${vp.name} ${theme}: ${String(e).slice(0, 120)}`);
      }
      await ctx.close();
    }
  }
}

const clickTab = (label) => async (page) => { await page.getByRole('tab', { name: label }).click(); await page.waitForTimeout(500); };

await shoot('landing', { authed: false, path: '/' });
await shoot('login', { authed: false, path: '/login' });
await shoot('invite', { authed: false, path: '/invite/ABC234' });
await shoot('dashboard', { path: '/dashboard' });
await shoot('dashboard-running', { path: '/dashboard', prepare: (m) => { m.db.user_sessions[0].active_timer = { category_id: '1', category_name: 'Physics', start_time: new Date(Date.now() - 37 * 60_000).toISOString() }; } });
await shoot('dashboard-firstrun', { path: '/dashboard', scenario: 'empty' });
await shoot('dashboard-buddies', { path: '/dashboard', after: async (p) => { await p.getByRole('button', { name: /buddies|Rafi/i }).first().click().catch(() => {}); await p.waitForTimeout(700); } });
await shoot('analytics-week', { path: '/analytics' });
await shoot('analytics-subjects', { path: '/analytics', after: clickTab('Subjects') });
await shoot('analytics-streak', { path: '/analytics', after: clickTab('Streak') });
await shoot('analytics-empty', { path: '/analytics', scenario: 'empty' });
await shoot('settings', { path: '/settings' });
await shoot('settings-empty', { path: '/settings', scenario: 'empty' });
await shoot('chat', { path: '/chat' });
await shoot('privacy', { authed: false, path: '/privacy' });
await shoot('terms', { authed: false, path: '/terms' });
await shoot('settings-delete', { path: '/settings', after: async (p) => { await p.getByRole('button', { name: /Delete my account/i }).click(); await p.waitForTimeout(500); } });
await shoot('dashboard-plan', { path: '/dashboard', after: async (p) => { await p.getByRole('button', { name: /Plan my day/i }).click(); await p.waitForTimeout(1500); } });

writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
await browser.close();
next.kill();
spawnSync('taskkill', ['/pid', String(next.pid), '/T', '/F'], { shell: true, stdio: 'ignore' });
mock.close();
process.exit(0);
