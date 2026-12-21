/**
 * "Studied time" for the home screen and the buddy bars.
 * Pure and presentation-only (the server's metrics logic is untouched).
 *
 * A session counts as studying when its category is one of the user's study
 * SUBJECTS (Physics, Chemistry...) or one of the legacy study categories.
 */
import { durationMinutes } from '@/lib/time';
import { commitmentAppliesOn } from '@/lib/challenge';
import { defaultActivityCategories } from '@/lib/constants';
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

// ------------------------------------------------------------------ setup gate
export const DEFAULT_QUICK_SUBJECTS = ['Physics', 'Chemistry', 'Math'];

/**
 * True for an existing user: the study tables exist (study_available) but they have
 * never saved a study profile. They get the "Set up your study profile" card on Home.
 */
export function needsStudySetup(
  data: { study_available: boolean; study: unknown | null } | null | undefined
): boolean {
  return !!data && data.study_available && !data.study;
}

export interface SetupPrefill {
  hours: number;
  subjects: string[];
  examDate: string;
}

/** Obvious life categories that are never a study subject (never prefilled in Quick Setup). */
const NON_STUDY_RE =
  /\b(youtube|social media|sleep|sleeping|eating|nutrition|work|family|leisure|transportation|chores?|personal time|health|fitness|spiritual)\b/i;

export function isNonStudyName(name: string): boolean {
  return NON_STUDY_RE.test(name);
}

/** True for a brand-new user: study tables exist, no profile and no plan at all. Home opens Quick Setup for them. */
export function isFirstRun(
  data: { study_available: boolean; study: unknown | null; challenge?: unknown | null } | null | undefined
): boolean {
  return !!data && data.study_available && !data.study && !data.challenge;
}

/**
 * What Quick Setup starts with for someone who already has a plan:
 *  - daily target = the active challenge's Study commitment (else 6h);
 *  - subjects = their own categories that are not one of the built-in life categories
 *    (Sleep, Work, Social Media ...), i.e. the ones they created, like "Physics";
 *  - exam date empty.
 * If a study profile already exists it wins over all of that.
 */
export function studySetupPrefill(
  challenge: { state?: string; commitments: Commitment[] } | null | undefined,
  categories: readonly { name: string }[],
  date: string,
  profile?: { subjects: string[]; daily_target_minutes: number; exam_date: string | null } | null
): SetupPrefill {
  // A saved profile is the source of truth; the plan/categories only fill in for people without one.
  if (profile && profile.subjects.length > 0) {
    const h = profile.daily_target_minutes > 0 ? Math.min(16, Math.max(0.5, profile.daily_target_minutes / 60)) : 6;
    return { hours: h, subjects: profile.subjects, examDate: profile.exam_date ?? '' };
  }
  const builtIn = new Set(defaultActivityCategories.map((n) => n.toLowerCase()));
  const own = categories
    .map((c) => c.name)
    .filter((n) => !builtIn.has(n.trim().toLowerCase()) && !isNonStudyName(n));
  const subjects = normalizeSubjects(own);

  const minutes = challenge && challenge.state !== 'completed' ? studyTargetMinutes(challenge.commitments, date) : null;
  const hours = minutes ? Math.min(16, Math.max(0.5, Math.round((minutes / 60) * 2) / 2)) : 6;

  return { hours, subjects: subjects.length > 0 ? subjects : DEFAULT_QUICK_SUBJECTS, examDate: '' };
}
