import 'server-only';
import type { Ctx } from './context';
import { addDays, dateRange, durationMinutes, startOfWeek } from '@/lib/time';
import { getEffectiveDate } from './effective-date';
import { listActivitiesBetween } from './activities';
import { loadStudyScope } from './study-scope';
import { isMissingStudySchema } from './study-errors';

/**
 * Study-only analytics, computed on the server from study sessions grouped by effective date
 * (the study day, in the user's timezone). Three views: this week, subjects, streak grid.
 */
export const STREAK_DAYS = 100;

export interface WeekDay {
  date: string;
  minutes: number;
  /** Target for that day, in minutes (0 = none set). */
  target: number;
}

export interface SubjectWeek {
  name: string;
  color: string;
  thisWeek: number;
  lastWeek: number;
}

export interface StreakCell {
  date: string;
  minutes: number;
  target: number;
}

export interface StudyAnalytics {
  today: string;
  weekStart: string;
  /** Always 7 entries, first day of the week first; days after today have 0 minutes. */
  week: WeekDay[];
  weekTotal: number;
  bestDay: { date: string; minutes: number } | null;
  subjects: SubjectWeek[];
  /** The last 100 study days, oldest first. */
  streak: StreakCell[];
}

const minutesOf = (a: { start_time: string; end_time: string }) => Math.max(0, durationMinutes(a.start_time, a.end_time));

export async function getStudyAnalytics(ctx: Ctx): Promise<StudyAnalytics> {
  const { effectiveDate } = await getEffectiveDate(ctx);
  const weekStart = startOfWeek(effectiveDate, ctx.weekStartDay);
  const from = addDays(effectiveDate, -(STREAK_DAYS - 1));
  const earliest = from < addDays(weekStart, -7) ? from : addDays(weekStart, -7);

  const scope = await loadStudyScope(ctx);
  const [activities, profileRes, targetsRes] = await Promise.all([
    listActivitiesBetween(ctx, earliest, effectiveDate, scope),
    ctx.supabase.from('study_profiles').select('daily_target_minutes').eq('user_id', ctx.userId).maybeSingle(),
    ctx.supabase
      .from('study_day_targets')
      .select('target_date, minutes')
      .eq('user_id', ctx.userId)
      .gte('target_date', earliest)
      .lte('target_date', addDays(effectiveDate, 7)),
  ]);
  const hasStudyTables = !isMissingStudySchema(profileRes.error);
  const defaultTarget = hasStudyTables ? ((profileRes.data?.daily_target_minutes as number | undefined) ?? 0) : 0;
  const overrides = new Map<string, number>();
  if (!isMissingStudySchema(targetsRes.error)) {
    for (const t of (targetsRes.data ?? []) as { target_date: string; minutes: number }[]) overrides.set(t.target_date, t.minutes);
  }
  const targetOn = (date: string) => overrides.get(date) ?? defaultTarget;

  const perDay = new Map<string, number>();
  const perSubject = new Map<string, SubjectWeek>();
  const lastWeekStart = addDays(weekStart, -7);
  for (const a of activities) {
    if (!a.effective_date) continue;
    const m = minutesOf(a);
    perDay.set(a.effective_date, (perDay.get(a.effective_date) ?? 0) + m);
    const inThis = a.effective_date >= weekStart && a.effective_date <= effectiveDate;
    const inLast = a.effective_date >= lastWeekStart && a.effective_date < weekStart;
    if (!inThis && !inLast) continue;
    const name = a.category?.name ?? 'Study';
    const row = perSubject.get(name) ?? { name, color: a.category?.color ?? '#808080', thisWeek: 0, lastWeek: 0 };
    if (inThis) row.thisWeek += m;
    else row.lastWeek += m;
    perSubject.set(name, row);
  }

  const week: WeekDay[] = dateRange(weekStart, addDays(weekStart, 6)).map((date) => ({
    date,
    minutes: date <= effectiveDate ? (perDay.get(date) ?? 0) : 0,
    target: targetOn(date),
  }));
  const weekTotal = week.reduce((s, d) => s + d.minutes, 0);
  const best = week.reduce<WeekDay | null>((b, d) => (d.minutes > (b?.minutes ?? 0) ? d : b), null);

  const streak: StreakCell[] = dateRange(from, effectiveDate).map((date) => ({
    date,
    minutes: perDay.get(date) ?? 0,
    target: targetOn(date),
  }));

  return {
    today: effectiveDate,
    weekStart,
    week,
    weekTotal,
    bestDay: best && best.minutes > 0 ? { date: best.date, minutes: best.minutes } : null,
    subjects: [...perSubject.values()].sort((a, b) => b.thisWeek + b.lastWeek - (a.thisWeek + a.lastWeek)),
    streak,
  };
}

