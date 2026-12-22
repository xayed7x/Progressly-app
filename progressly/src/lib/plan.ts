/** "Plan my day": pure helpers (fallback split, prompt, validation of the model's JSON). */
import { formatMinutes } from '@/lib/format';

/** Plan-my-day requests per person per day. MUST match consume_plan_request() in migrations/010_ai.sql. */
export const PLAN_DAILY_LIMIT = 3;

export interface PlanBlock {
  subject: string;
  minutes: number;
  /** HH:mm, the user's local time. */
  start: string;
}

export interface PlanInput {
  subjects: string[];
  targetMinutes: number;
  studiedMinutes: number;
  /** Local minutes since midnight. */
  nowMinutes: number;
  examDays: number | null;
  /** This week's minutes per subject (own numbers). */
  weekBySubject: Record<string, number>;
}

export interface DayPlan {
  blocks: PlanBlock[];
  source: 'ai' | 'basic';
  remaining_minutes: number;
}

const LAST_END = 23 * 60 + 30;
const BREAK = 10;

export const hhmm = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

export function parseHHMM(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

export const remainingMinutes = (i: Pick<PlanInput, 'targetMinutes' | 'studiedMinutes'>) =>
  Math.max(0, Math.round(i.targetMinutes - i.studiedMinutes));

const ceil5 = (n: number) => Math.ceil(n / 5) * 5;
const round5 = (n: number) => Math.max(5, Math.round(n / 5) * 5);

/** No AI: equal blocks of about an hour, least-studied subjects first, short breaks, nothing after 23:30. */
export function fallbackPlan(input: PlanInput): PlanBlock[] {
  const remaining = remainingMinutes(input);
  if (remaining < 15 || input.subjects.length === 0) return [];
  const n = Math.max(1, Math.ceil(remaining / 60));
  const size = round5(remaining / n);
  const order = input.subjects
    .map((s, i) => ({ s, i, w: input.weekBySubject[s] ?? 0 }))
    .sort((a, b) => a.w - b.w || a.i - b.i)
    .map((x) => x.s);

  const blocks: PlanBlock[] = [];
  let at = Math.max(ceil5(input.nowMinutes), 6 * 60);
  let left = remaining;
  for (let k = 0; k < n && left > 0; k++) {
    const minutes = Math.min(left, k === n - 1 ? left : size);
    if (at + minutes > LAST_END) break;
    blocks.push({ subject: order[k % order.length], minutes, start: hhmm(at) });
    left -= minutes;
    at += minutes + BREAK;
  }
  return blocks;
}

export const PLAN_SYSTEM_PROMPT =
  'You plan one study day for a student. Use only the subjects you are given and only the numbers you are given. ' +
  'Be realistic: blocks of 25 to 90 minutes with a break of at least 10 minutes between them, starting after the current time. ' +
  'Put weaker or less-studied subjects earlier. Answer with JSON only, in this exact shape: ' +
  '{"blocks":[{"subject":"<one of the subjects>","minutes":<integer>,"start":"HH:mm"}]}';

export function buildPlanPrompt(i: PlanInput): string {
  const subjects = i.subjects.map((s) => `${s} (${formatMinutes(i.weekBySubject[s] ?? 0)} this week)`).join(', ');
  return [
    `Current local time: ${hhmm(i.nowMinutes)}`,
    `Minutes still to study today: ${remainingMinutes(i)}`,
    `Latest end time: ${hhmm(LAST_END)}`,
    `Subjects: ${subjects}`,
    i.examDays !== null ? `Days until the exam: ${i.examDays}` : null,
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Accepts the model's answer only if it is safe to show: known subjects, sane lengths, no overlaps,
 * in the future, and not far over what is left to study. Returns null otherwise (caller uses the fallback).
 */
export function validateAiPlan(raw: unknown, input: PlanInput): PlanBlock[] | null {
  let data: unknown = raw;
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw.trim().replace(/^```(?:json)?|```$/g, ''));
    } catch {
      return null;
    }
  }
  const list = Array.isArray(data) ? data : (data as { blocks?: unknown } | null)?.blocks;
  if (!Array.isArray(list) || list.length === 0 || list.length > 8) return null;

  const canonical = new Map(input.subjects.map((s) => [s.toLowerCase(), s]));
  const blocks: PlanBlock[] = [];
  for (const item of list) {
    const b = item as { subject?: unknown; minutes?: unknown; start?: unknown };
    const subject = typeof b.subject === 'string' ? canonical.get(b.subject.trim().toLowerCase()) : undefined;
    const start = parseHHMM(b.start);
    const minutes = typeof b.minutes === 'number' && Number.isFinite(b.minutes) ? Math.round(b.minutes) : NaN;
    if (!subject || start === null || !(minutes >= 10 && minutes <= 180)) return null;
    blocks.push({ subject, minutes, start: hhmm(start) });
  }
  blocks.sort((a, b) => parseHHMM(a.start)! - parseHHMM(b.start)!);

  let prevEnd = input.nowMinutes - 5;
  for (const b of blocks) {
    const s = parseHHMM(b.start)!;
    if (s < prevEnd || s < input.nowMinutes - 5 || s + b.minutes > LAST_END) return null;
    prevEnd = s + b.minutes;
  }
  const total = blocks.reduce((sum, b) => sum + b.minutes, 0);
  if (total > remainingMinutes(input) + 15 || total < Math.min(remainingMinutes(input), 30) * 0.5) return null;
  return blocks;
}
