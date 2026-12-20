import 'server-only';
import type { Ctx } from './context';
import { addDays, dateRange, diffDays, durationMinutes } from '@/lib/time';
import { getEffectiveDate } from './effective-date';
import { listActivitiesBetween } from './activities';
import { listCategories } from './categories';
import { listTargets } from './goals-targets';
import { getCurrentChallenge } from './challenges';
import { computeDayProgress, normalizeCommitmentStatus } from '@/lib/challenge';
import { UNCATEGORIZED } from '@/lib/day-summary';
import type { ActivityDto } from '@/lib/types';

/**
 * Analytics are computed on the server from activities grouped by
 * effective_date (the wake-to-wake day) in the user's timezone - never from
 * the creation timestamp and never from the server's/UTC date.
 */

const WEEK_DAYS = 7;
const MONTH_DAYS = 30;

const minutes = (a: ActivityDto) => durationMinutes(a.start_time, a.end_time);
const sum = (list: ActivityDto[]) => list.reduce((s, a) => s + minutes(a), 0);

export async function getAnalyticsOverview(ctx: Ctx) {
  const { today, effectiveDate } = await getEffectiveDate(ctx);
  const monthStart = addDays(effectiveDate, -(MONTH_DAYS - 1));
  const weekStart = addDays(effectiveDate, -(WEEK_DAYS - 1));

  const [month, challenge] = await Promise.all([
    listActivitiesBetween(ctx, monthStart, today),
    getCurrentChallenge(ctx, effectiveDate),
  ]);

  const todayActs = month.filter((a) => a.effective_date === effectiveDate);
  const weekActs = month.filter((a) => a.effective_date !== null && a.effective_date >= weekStart);

  const byCategory = new Map<string, number>();
  for (const a of weekActs) {
    const name = a.category?.name ?? UNCATEGORIZED.name;
    byCategory.set(name, (byCategory.get(name) ?? 0) + minutes(a));
  }
  const topCategories = [...byCategory.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, duration]) => ({ name, duration }));

  const monthTotal = sum(month);
  const activeDays = new Set(month.map((a) => a.effective_date)).size;

  return {
    todayTotal: sum(todayActs),
    weekTotal: sum(weekActs),
    monthTotal,
    dailyAverage: activeDays > 0 ? monthTotal / activeDays : 0,
    topCategories,
    challengeProgress: challenge
      ? {
          name: challenge.name,
          dayNumber: challenge.progress.dayNumber,
          totalDays: challenge.progress.totalDays,
          percentComplete: challenge.progress.percentComplete,
          state: challenge.state,
        }
      : null,
    activityCount: { today: todayActs.length, week: weekActs.length, month: month.length },
  };
}

export async function getTrendsData(ctx: Ctx, days: number = 30) {
  const span = Math.min(Math.max(Math.trunc(days) || 30, 1), 365);
  const { today, effectiveDate } = await getEffectiveDate(ctx);
  const activities = await listActivitiesBetween(ctx, addDays(effectiveDate, -(span - 1)), today);

  const daily = new Map<string, { total: number; categories: Record<string, number> }>();
  for (const a of activities) {
    if (!a.effective_date) continue;
    const entry = daily.get(a.effective_date) ?? { total: 0, categories: {} };
    const m = minutes(a);
    const cat = a.category?.name ?? UNCATEGORIZED.name;
    entry.total += m;
    entry.categories[cat] = (entry.categories[cat] ?? 0) + m;
    daily.set(a.effective_date, entry);
  }

  return [...daily.entries()]
    .map(([date, d]) => ({ date, total: Math.round(d.total), ...d.categories }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Target (hours/day) vs. actual average over the last 7 days. */
export async function getComparisonData(ctx: Ctx) {
  const { today, effectiveDate } = await getEffectiveDate(ctx);
  const [targets, categories, activities] = await Promise.all([
    listTargets(ctx),
    listCategories(ctx),
    listActivitiesBetween(ctx, addDays(effectiveDate, -(WEEK_DAYS - 1)), today),
  ]);

  const actualHours: Record<string, number> = {};
  for (const a of activities) {
    const name = a.category?.name ?? UNCATEGORIZED.name;
    actualHours[name] = (actualHours[name] ?? 0) + minutes(a) / 60;
  }

  return targets.map((t) => {
    const actual = (actualHours[t.category_name] ?? 0) / WEEK_DAYS;
    const target = t.target_hours || 0;
    return {
      category: t.category_name,
      color: categories.find((c) => c.name === t.category_name)?.color ?? '#808080',
      target: Math.round(target * 10) / 10,
      actual: Math.round(actual * 10) / 10,
      percentage: target > 0 ? Math.round((actual / target) * 100) : 0,
      difference: Math.round((actual - target) * 10) / 10,
    };
  });
}

/**
 * Day-by-day challenge history (newest first). Uses the same computeDayProgress
 * as the dashboard and the stored metrics, so the three always agree. Days
 * without any logged activity appear as 0% (a miss).
 */
export async function getDailyHistory(ctx: Ctx) {
  const { today, effectiveDate } = await getEffectiveDate(ctx);
  const challenge = await getCurrentChallenge(ctx, effectiveDate);
  if (!challenge) return { data: [], challenge: null };

  const end = challenge.end_date < today ? challenge.end_date : today;
  if (diffDays(challenge.start_date, end) < 0) {
    return { data: [], challenge: summarizeChallenge(challenge) };
  }

  const activities = await listActivitiesBetween(ctx, challenge.start_date, end);
  const byDate = new Map<string, ActivityDto[]>();
  for (const a of activities) {
    if (!a.effective_date) continue;
    const list = byDate.get(a.effective_date) ?? [];
    list.push(a);
    byDate.set(a.effective_date, list);
  }

  const days = dateRange(challenge.start_date, end).map((date) => {
    const dayActs = byDate.get(date) ?? [];
    const progress = computeDayProgress(
      challenge.commitments ?? [],
      dayActs.map((a) => ({
        start_time: a.start_time,
        end_time: a.end_time,
        category_id: a.category_id,
        category_name: a.category?.name ?? null,
      })),
      date
    );

    const commitmentDetails = (challenge.commitments ?? []).map((c) => {
      const status = normalizeCommitmentStatus(progress.statuses[c.id]);
      const applicable = status && status.status !== 'not_applicable';
      const achieved =
        typeof status?.actual === 'number' ? status.actual : status?.actual === 'yes' ? 1 : 0;
      return {
        habit: c.habit,
        target: c.target,
        achieved,
        unit: c.unit ?? '',
        isComplete: applicable ? (status?.completion_pct ?? 0) >= 100 : false,
      };
    });

    return {
      date,
      dayNumber: diffDays(challenge.start_date, date) + 1,
      overallCompletion: Math.round(progress.overallPct),
      hasActivity: dayActs.length > 0,
      commitmentDetails,
    };
  });

  return { data: days.reverse(), challenge: summarizeChallenge(challenge) };
}

function summarizeChallenge(c: { name: string; duration_days: number; start_date: string; end_date: string }) {
  return { name: c.name, totalDays: c.duration_days, startDate: c.start_date, endDate: c.end_date };
}
