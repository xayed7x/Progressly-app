/**
 * "Studied time" for the home screen and the buddy bars.
 * Pure and presentation-only (the server's metrics logic is untouched).
 *
 * A session counts as studying when its category is one of the user's study
 * SUBJECTS (Physics, Chemistry...) or one of the legacy study categories.
 */
import { durationMinutes } from '@/lib/time';
import { commitmentAppliesOn } from '@/lib/challenge';
import type { Commitment } from '@/lib/types';

const LEGACY_STUDY_NAMES = ['study', 'skill development'];

/** Suggested subjects for the quick setup (students can add their own). */
export const SUGGESTED_SUBJECTS = [
  'Physics',
  'Chemistry',
  'Math',
  'Biology',
  'English',
  'Bangla',
  'ICT',
  'Higher Math',
  'Accounting',
  'Economics',
];

export const MAX_SUBJECTS = 20;

export function isStudyCategory(name: string | null | undefined, subjects: readonly string[] = []): boolean {
  if (!name) return false;
  const key = name.trim().toLowerCase();
  if (LEGACY_STUDY_NAMES.includes(key)) return true;
  return subjects.some((s) => s.trim().toLowerCase() === key);
}

export function studiedMinutes(
  activities: { start_time: string; end_time: string; category: { name: string } | null }[],
  subjects: readonly string[] = []
): number {
  let total = 0;
  for (const a of activities) {
    if (isStudyCategory(a.category?.name, subjects)) total += Math.max(0, durationMinutes(a.start_time, a.end_time));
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

/** Cleans a subject list: trims, collapses spaces, drops blanks/duplicates (case-insensitive), caps length. */
export function normalizeSubjects(input: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of input) {
    const name = raw.replace(/\s+/g, ' ').trim().slice(0, 40);
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
    if (out.length >= MAX_SUBJECTS) break;
  }
  return out;
}

/** Hours typed by a student -> whole minutes, clamped to 0-24h. */
export function hoursToMinutes(hours: number): number {
  if (!Number.isFinite(hours)) return 0;
  return Math.min(24 * 60, Math.max(0, Math.round(hours * 60)));
}
