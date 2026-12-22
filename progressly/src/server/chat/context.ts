import 'server-only';
import type { Ctx } from '../context';
import { addDays } from '@/lib/time';
import { summarizeByCategory, type CategoryTotal } from '@/lib/day-summary';
import { buildCoachContext, CONTEXT_SUMMARY_DAYS } from '@/lib/chat/context';
import { getEffectiveDate } from '../effective-date';
import { getCurrentChallenge } from '../challenges';
import { computeChallengeStats, listMetrics } from '../metrics';
import { listActivitiesBetween } from '../activities';

/** Loads everything the coach may see and renders it as the DATA block. */
export async function loadCoachContext(ctx: Ctx): Promise<string> {
  const { today, effectiveDate } = await getEffectiveDate(ctx);
  const from = addDays(effectiveDate, -(CONTEXT_SUMMARY_DAYS - 1));

  const [challenge, activities] = await Promise.all([
    getCurrentChallenge(ctx, effectiveDate),
    listActivitiesBetween(ctx, from, effectiveDate),
  ]);

  const metrics = challenge ? await listMetrics(ctx, challenge.id) : [];
  const stats = challenge ? computeChallengeStats(challenge, metrics, effectiveDate) : null;

  const byDay = new Map<string, typeof activities>();
  for (const a of activities) {
    if (!a.effective_date) continue;
    const list = byDay.get(a.effective_date) ?? [];
    list.push(a);
    byDay.set(a.effective_date, list);
  }
  const dailyTotals: Record<string, CategoryTotal[]> = {};
  for (const [date, list] of byDay) dailyTotals[date] = summarizeByCategory(list);

  return buildCoachContext({
    timeZone: ctx.timeZone,
    today,
    effectiveDate,
    challenge,
    stats,
    metrics,
    dailyTotals,
  });
}
