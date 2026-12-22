import 'server-only';
import type { Ctx } from './context';
import { addDays, todayInTimeZone } from '@/lib/time';
import { getEffectiveDate } from './effective-date';
import { listActivitiesBetween, DASHBOARD_WINDOW_DAYS } from './activities';
import { loadStudyScope } from './study-scope';
import { getCurrentChallenge } from './challenges';
import { computeChallengeStats, listMetrics } from './metrics';
import { loadStudy } from './study';
import type { DashboardPayload } from '@/lib/types';

/** Everything the dashboard needs in one call (last 60 days of activities). */
export async function getDashboard(ctx: Ctx): Promise<DashboardPayload> {
  // "today" is pure clock math, so the activity window and categories start immediately,
  // in parallel with the effective-date lookup (which itself runs 3 queries in parallel).
  const today = todayInTimeZone(ctx.timeZone, ctx.now);
  const windowStart = addDays(today, -(DASHBOARD_WINDOW_DAYS - 1));

  const scopeP = loadStudyScope(ctx);
  const activitiesP = scopeP.then((scope) => listActivitiesBetween(ctx, windowStart, today, scope));
  const categoriesP = scopeP.then((scope) => [...scope.categories.values()]);
  const { effectiveDate } = await getEffectiveDate(ctx);

  // Challenge (+ its metrics) and study state are independent of each other.
  const challengeP = getCurrentChallenge(ctx, effectiveDate).then(async (c) => {
    if (!c) return { challenge: null, metrics: [] as Awaited<ReturnType<typeof listMetrics>> };
    return { challenge: c, metrics: await listMetrics(ctx, c.id) };
  });
  const [activities, categories, { challenge, metrics }, studyState] = await Promise.all([
    activitiesP,
    categoriesP,
    challengeP,
    loadStudy(ctx, effectiveDate),
  ]);

  let todayMetrics = null;
  let stats = null;
  if (challenge) {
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
    day_start_hour: ctx.dayStartHour,
    week_start_day: ctx.weekStartDay,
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
