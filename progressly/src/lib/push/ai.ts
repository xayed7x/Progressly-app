/**
 * AI-written notification texts. The model only ever sees the person's OWN numbers, their subject
 * names, the days left to their exam, and buddy totals they can already see in the app. Every text
 * is optional: any failure falls back to the plain template.
 */
import type { PlannedPush } from './cron';
import type { PushPayload } from './messages';
import { formatMinutes } from '@/lib/format';

export const AI_TEXT_MAX_CHARS = 140;
/** At most this many AI texts per person per day (enforced in SQL too: cron_consume_ai_text). */
export const AI_TEXTS_PER_DAY = 3;

export type AiKind = 'evening_reminder' | 'morning_plan' | 'weekly_result';

/** Numbers about one person. No notes, no free text, nothing about other people except what they already see. */
export interface AiFacts {
  kind: AiKind;
  studiedMinutes?: number;
  targetMinutes?: number;
  yesterdayMinutes?: number;
  weekMinutes?: number;
  examDays?: number | null;
  subjects?: string[];
  rank?: number;
  people?: number;
  aheadName?: string | null;
  aheadGap?: number | null;
}

export const AI_SYSTEM_PROMPT =
  'You write one short push-notification text for a student using a study-timer app. ' +
  `Maximum ${AI_TEXT_MAX_CHARS} characters, one or two short sentences, plain text only, no emoji, no hashtags, no quotes. ` +
  'Friendly and specific: use the exact numbers you are given. Never shame, never guilt, never compare the person unfavourably, ' +
  'never invent facts or numbers that are not in the data. Write in English. Output only the notification text.';

function line(label: string, value: string | number | null | undefined): string | null {
  return value === null || value === undefined || value === '' ? null : `${label}: ${value}`;
}

export function buildAiPrompt(f: AiFacts): string {
  const task: Record<AiKind, string> = {
    evening_reminder: 'Task: an evening nudge. The student is behind today and may still fit a session in.',
    morning_plan: 'Task: a morning plan for today. Suggest where to start, using their subjects.',
    weekly_result: 'Task: the weekly result among study buddies. Celebrate or encourage, kindly.',
  };
  const lines = [
    task[f.kind],
    line('Studied today', f.studiedMinutes !== undefined ? formatMinutes(f.studiedMinutes) : null),
    line('Daily target', f.targetMinutes !== undefined && f.targetMinutes > 0 ? formatMinutes(f.targetMinutes) : null),
    line('Studied yesterday', f.yesterdayMinutes !== undefined ? formatMinutes(f.yesterdayMinutes) : null),
    line('Studied this week so far', f.weekMinutes !== undefined ? formatMinutes(f.weekMinutes) : null),
    line('Days until exam', f.examDays ?? null),
    line('Subjects', f.subjects && f.subjects.length ? f.subjects.slice(0, 8).join(', ') : null),
    line('Rank this week', f.rank !== undefined && f.people ? `#${f.rank} of ${f.people}` : null),
    line('Ahead of them', f.aheadName && f.aheadGap ? `${f.aheadName} by ${formatMinutes(f.aheadGap)}` : null),
  ];
  return lines.filter(Boolean).join('\n');
}

/** Cleans the model output. Returns null when it is not usable (empty, too long, multi-paragraph, has links). */
export function sanitizeAiText(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let t = raw.replace(/\s+/g, ' ').trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim();
  if (!t) return null;
  if (/https?:\/\/|www\./i.test(t)) return null;
  if (t.length > AI_TEXT_MAX_CHARS) {
    // Cut at the last sentence end that fits; otherwise refuse (a chopped sentence reads badly).
    const cut = t.slice(0, AI_TEXT_MAX_CHARS);
    const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
    const endsHere = /[.!?]$/.test(cut) ? cut.length : -1;
    const at = Math.max(end + 1, endsHere);
    if (at < 30) return null;
    t = cut.slice(0, at).trim();
  }
  return t;
}

/** What the model may see about a person, from cron_ai_context(). */
export interface AiContext {
  uid: string;
  subjects: string[];
  exam_days: number | null;
  today_minutes: number;
  yesterday_minutes: number;
  target_minutes: number;
  week_minutes: number;
}

export interface AiDeps {
  /** Takes one of the person's 3 daily AI texts. false = used up (or the call failed). */
  consume: (userId: string, localDate: string) => Promise<boolean>;
  /** Calls the model. null = failed. */
  generate: (facts: AiFacts) => Promise<string | null>;
  localDate: (timeZone: string) => string;
}

export interface AiRunStats {
  tried: number;
  used: number;
  quota_used_up: number;
  model_failed: number;
}

const TITLES: Record<AiKind, string> = {
  evening_reminder: 'Time for a study session?',
  morning_plan: 'Your plan for today',
  weekly_result: 'Week result',
};

function factsFor(plan: PlannedPush, ctx: AiContext | undefined): AiFacts | null {
  const kind = plan.type as AiKind;
  if (plan.type === 'evening_reminder' || plan.type === 'morning_plan') {
    if (!ctx) return null;
    return {
      kind,
      studiedMinutes: ctx.today_minutes,
      targetMinutes: ctx.target_minutes,
      yesterdayMinutes: ctx.yesterday_minutes,
      weekMinutes: ctx.week_minutes,
      examDays: ctx.exam_days,
      subjects: ctx.subjects,
    };
  }
  if (plan.type === 'weekly_result') {
    const w = plan.facts;
    if (!w) return null;
    return { kind, weekMinutes: w.minutes, rank: w.rank, people: w.people, aheadName: w.aheadName, aheadGap: w.aheadGap };
  }
  return null;
}

/**
 * Replaces the template body with an AI text where possible. Only plans that WILL be delivered should be
 * passed in (so the daily AI quota is not burned on blocked sends). The template is the fallback for everything.
 */
export async function enrichWithAi(
  plans: PlannedPush[],
  contexts: ReadonlyMap<string, AiContext>,
  deps: AiDeps
): Promise<{ plans: PlannedPush[]; stats: AiRunStats }> {
  const stats: AiRunStats = { tried: 0, used: 0, quota_used_up: 0, model_failed: 0 };
  const out = await Promise.all(
    plans.map(async (plan) => {
      if (plan.type !== 'evening_reminder' && plan.type !== 'morning_plan' && plan.type !== 'weekly_result') return plan;
      const facts = factsFor(plan, contexts.get(plan.target.userId));
      if (!facts) return plan;
      stats.tried++;
      try {
        if (!(await deps.consume(plan.target.userId, deps.localDate(plan.target.timeZone)))) {
          stats.quota_used_up++;
          return plan;
        }
        const text = sanitizeAiText(await deps.generate(facts));
        if (!text) {
          stats.model_failed++;
          return plan;
        }
        stats.used++;
        const payload: PushPayload = { ...plan.payload, title: TITLES[plan.type as AiKind], body: text };
        return { ...plan, payload };
      } catch {
        stats.model_failed++;
        return plan;
      }
    })
  );
  return { plans: out, stats };
}
