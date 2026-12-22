import 'server-only';
import type { Ctx } from './context';
import { ApiError, badRequest } from './errors';
import { getEffectiveDate } from './effective-date';
import { loadStudy } from './study';
import { loadStudyScope } from './study-scope';
import { listActivitiesBetween } from './activities';
import { generateText, geminiConfigured } from './ai/gemini';
import { trackEvent } from './events';
import { localParts } from '@/lib/push/rules';
import { diffDays, startOfWeek } from '@/lib/time';
import { durationMinutes } from '@/lib/time';
import {
  PLAN_DAILY_LIMIT,
  PLAN_SYSTEM_PROMPT,
  buildPlanPrompt,
  fallbackPlan,
  remainingMinutes,
  validateAiPlan,
  type DayPlan,
  type PlanInput,
} from '@/lib/plan';

export const PLAN_LIMIT_MESSAGE = `You have used today's ${PLAN_DAILY_LIMIT} plans. Your quota resets tomorrow.`;

/** Takes one of today's plan requests. null = the counter is not available (migration missing): plan without AI. */
async function consumePlan(ctx: Ctx): Promise<{ allowed: boolean; used: number } | null> {
  const { data, error } = await ctx.supabase.rpc('consume_plan_request');
  if (error) {
    console.warn('[plan] quota rpc failed', { code: error.code ?? 'unknown' });
    return null;
  }
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row.allowed !== 'boolean') return null;
  return { allowed: row.allowed, used: Number(row.used ?? 0) };
}

/**
 * "Plan my day": today's remaining minutes split into timed blocks. One AI call (max 3 a day), validated,
 * with a plain split as the fallback whenever the AI is off, busy or answers badly. The model sees only
 * the person's own subjects and numbers.
 */
export async function planMyDay(ctx: Ctx): Promise<DayPlan & { used_today: number | null; limit: number }> {
  const { effectiveDate } = await getEffectiveDate(ctx);
  const { available, study } = await loadStudy(ctx, effectiveDate);
  if (!available || !study || study.profile.subjects.length === 0) throw badRequest('Set up your study plan first.');

  const scope = await loadStudyScope(ctx);
  const weekStart = startOfWeek(effectiveDate, ctx.weekStartDay);
  const activities = await listActivitiesBetween(ctx, weekStart, effectiveDate, scope);
  const weekBySubject: Record<string, number> = {};
  let studied = 0;
  for (const a of activities) {
    const m = Math.max(0, durationMinutes(a.start_time, a.end_time));
    const name = study.profile.subjects.find((s) => s.toLowerCase() === (a.category?.name ?? '').toLowerCase());
    if (name) weekBySubject[name] = (weekBySubject[name] ?? 0) + m;
    if (a.effective_date === effectiveDate) studied += m;
  }

  const input: PlanInput = {
    subjects: study.profile.subjects,
    targetMinutes: study.today_target_minutes,
    studiedMinutes: studied,
    nowMinutes: localParts(ctx.now, ctx.timeZone).minutes,
    examDays: study.profile.exam_date ? diffDays(effectiveDate, study.profile.exam_date) : null,
    weekBySubject,
  };
  const remaining = remainingMinutes(input);
  const basic = (used: number | null) => ({
    blocks: fallbackPlan(input),
    source: 'basic' as const,
    remaining_minutes: remaining,
    used_today: used,
    limit: PLAN_DAILY_LIMIT,
  });
  if (remaining < 15 || !geminiConfigured()) {
    if (remaining >= 15) trackEvent(ctx.supabase, 'plan_created', { source: 'basic' });
    return basic(null);
  }

  const quota = await consumePlan(ctx);
  if (quota && !quota.allowed) throw new ApiError(429, PLAN_LIMIT_MESSAGE, 'plan_limit');
  if (!quota) {
    trackEvent(ctx.supabase, 'plan_created', { source: 'basic' });
    return basic(null);
  }

  const text = await generateText(
    { system: PLAN_SYSTEM_PROMPT, prompt: buildPlanPrompt(input), maxOutputTokens: 1024, json: true, temperature: 0.4 },
    'plan'
  );
  const blocks = text ? validateAiPlan(text, input) : null;
  if (!blocks) {
    trackEvent(ctx.supabase, 'plan_created', { source: 'basic' });
    return basic(quota.used);
  }
  trackEvent(ctx.supabase, 'plan_created', { source: 'ai' });
  return { blocks, source: 'ai', remaining_minutes: remaining, used_today: quota.used, limit: PLAN_DAILY_LIMIT };
}
