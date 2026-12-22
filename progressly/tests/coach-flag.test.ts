import { describe, expect, it } from 'vitest';
import { COACH_ENABLED } from '@/lib/features';

describe('coach feature flag', () => {
  it('is on by default and off only when NEXT_PUBLIC_COACH_ENABLED is exactly "false"', () => {
    expect(process.env.NEXT_PUBLIC_COACH_ENABLED).not.toBe('false');
    expect(COACH_ENABLED).toBe(true);
  });
});
