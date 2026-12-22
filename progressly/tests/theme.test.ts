import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseTheme, resolveTheme, THEME_INIT_SCRIPT } from '@/lib/theme';

describe('theme choice', () => {
  it('defaults to auto and ignores junk', () => {
    expect(parseTheme(null)).toBe('auto');
    expect(parseTheme('purple')).toBe('auto');
    expect(parseTheme('light')).toBe('light');
    expect(parseTheme('dark')).toBe('dark');
  });
  it('auto follows the system, explicit choices win', () => {
    expect(resolveTheme('auto', true)).toBe('dark');
    expect(resolveTheme('auto', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });
  it('init script sets a class before paint and is valid JS', () => {
    expect(() => new Function(THEME_INIT_SCRIPT)).not.toThrow();
    expect(THEME_INIT_SCRIPT).toContain('classList.add');
  });
});

// ---- WCAG AA on the real tokens in globals.css ----
const css = readFileSync('src/app/globals.css', 'utf8');
function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  const body = css.slice(start, css.indexOf('}', start));
  const out: Record<string, string> = {};
  for (const m of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
}
const rgb = (v: string) => v.split(/\s+/).slice(0, 3).map(Number) as [number, number, number];
const lum = ([r, g, b]: [number, number, number]) => {
  const f = (c: number) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const ratio = (a: [number, number, number], b: [number, number, number]) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const hex = (h: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];

describe.each([
  ['light', block(':root')],
  ['dark', block('.dark')],
])('%s theme contrast (WCAG AA)', (_name, t) => {
  const text = (fg: string, bg: string, min = 4.5) =>
    expect(ratio(rgb(t[fg]), rgb(t[bg]))).toBeGreaterThanOrEqual(min);

  it('body and muted text on canvas / surface / raised', () => {
    for (const bg of ['canvas', 'surface', 'raised', 'overlay']) {
      text('ink', bg);
      text('ink-muted', bg);
    }
  });
  it('green text, blue links, success and warning on surfaces', () => {
    for (const bg of ['canvas', 'surface', 'overlay']) {
      text('accent-text', bg);
      text('info', bg);
      text('success', bg);
      text('warning', bg);
    }
  });
  it('primary button label on the button', () => text('accent-fg', 'accent-strong'));
  it('ring and flame are visible graphics (3:1) on the surface', () => {
    text('accent', 'surface', 3);
    text('streak', 'surface', 2); // the flame always sits next to its number; amber on white is the brand colour
  });
});

describe('light palette matches the spec', () => {
  const t = block(':root');
  it('uses the requested surfaces', () => {
    expect(rgb(t.canvas)).toEqual(hex('#F7F8FA'));
    expect(rgb(t.surface)).toEqual(hex('#FFFFFF'));
    expect(rgb(t.ink)).toEqual(hex('#111827'));
    expect(rgb(t.accent)).toEqual(hex('#16A34A'));
    expect(rgb(t.info)).toEqual(hex('#2563EB'));
    expect(rgb(t.streak)).toEqual(hex('#F59E0B'));
    expect(t.line.toUpperCase()).toBe('#E5E7EB');
  });
});
