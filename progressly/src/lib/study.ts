/**
 * "Studied time" for the home screen: minutes in study-like categories, and the
 * daily target taken from the active challenge's study commitments.
 * Pure and presentation-only (the server's metrics logic is untouched).
 */
import { durationMinutes } from '@/lib/time';
import { commitmentAppliesOn } from '@/lib/challenge';
import type { Commitment } from '@/lib/types';

const STUDY_NAMES = ['study', 'skill development'];

export function isStudyCategory(name: string | null | undefined): boolean {
  return !!name && STUDY_NAMES.includes(name.trim().toLowerCase());
}

export function studiedMinutes(
  activities: { start_time: string; end_time: string; category: { name: string } | null }[]
): number {
  let total = 0;
  for (const a of activities) {
    if (isStudyCategory(a.category?.name)) total += Math.max(0, durationMinutes(a.start_time, a.end_time));
  }
  return total;
}

/** Sum of today's numeric study commitments in minutes, or null when there is none. */
export function studyTargetMinutes(commitments: Commitment[], date: string): number | null {
  let total = 0;
  let found = false;
  for (const c of commitments) {
    if (!isStudyCategory(c.category) || !commitmentAppliesOn(c, date)) continue;
    if (c.target === 'complete') continue;
    const n = Number(c.target);
    if (!Number.isFinite(n) || n <= 0) continue;
    total += c.unit === 'minutes' ? n : n * 60;
    found = true;
  }
  return found ? total : null;
}
