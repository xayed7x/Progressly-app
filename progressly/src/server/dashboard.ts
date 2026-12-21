import 'server-only';
import type { Ctx } from './context';
import { addDays } from '@/lib/time';
import { getEffectiveDate } from './effective-date';
import { listActivitiesBetween, DASHBOARD_WINDOW_DAYS } from './activities';
import { listCategories } from './categories';
import { getCurrentChallenge } from './challenges';
import { computeChallengeStats, listMetrics } from './metrics';
import { loadStudy } from './study';
import type { DashboardPayload } from '@/lib/types';

/** Everything the dashboard needs in one call (last 60 days of activities). */
export async function getDashboard(ctx: Ctx): Promise<DashboardPayload> {
  const { today, effectiveDate } = await getEffectiveDate(ctx);
  const windowStart = addDays(today, -(DASHBOARD_WINDOW_DAYS - 1));

  const [activities, categories, challenge, studyState] = await Promise.all([
    listActivitiesBetween(ctx, windowStart, today),
    listCategories(ctx),
    getCurrentChallenge(ctx, effectiveDate),
    loadStudy(ctx, effectiveDate),
  ]);

  let todayMetrics = null;
  let stats = null;
  if (challenge) {
    const metrics = await listMetrics(ctx, challenge.id);
    todayMetrics = metrics.find((m) => m.date === effectiveDate) ?? null;
    stats = computeChallengeStats(challenge, metrics, effectiveDate);
  }

  // Latest logged end time of the day the user is living (for the next form).
  const todays = activities.filter((a) => a.effective_date === effectiveDate);
  const lastEndTime = todays.length > 0 ? todays.reduce((a, b) => (b.id > a.id ? b : a)).end_time : null;

  return {
    timezone: ctx.timeZone,
    today,
    effective_date: effectiveDate,
    window_start: windowStart,
    activities,
    categories,
    last_end_time: lastEndTime,
    challenge,
    today_metrics: todayMetrics,
    stats,
    study: studyState.study,
    study_available: studyState.available,
  };
}
