import { describe, expect, it } from 'vitest';
import { COACH_ENABLED } from '@/lib/features';

describe('coach feature flag', () => {
  it('is off unless NEXT_PUBLIC_COACH_ENABLED is exactly "true"', () => {
    expect(process.env.NEXT_PUBLIC_COACH_ENABLED).not.toBe('true');
    expect(COACH_ENABLED).toBe(false);
  });
});
