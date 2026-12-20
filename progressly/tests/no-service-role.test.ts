import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = path.join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

describe('secrets hygiene', () => {
  it('never references a service-role key in app code', () => {
    const offenders = walk(path.resolve(__dirname, '../src'))
      .filter((f) => /\.(ts|tsx)$/.test(f))
      .filter((f) => /service_role|SERVICE_ROLE/i.test(readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });

  it('never exposes the Gemini key to the browser', () => {
    const offenders = walk(path.resolve(__dirname, '../src'))
      .filter((f) => /\.(ts|tsx)$/.test(f))
      .filter((f) => /NEXT_PUBLIC_GEMINI/i.test(readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });
});
