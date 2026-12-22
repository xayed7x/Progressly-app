import 'server-only';
import { z } from 'zod';
import type { Ctx } from './context';
import { badRequest, notFound, unwrap, unwrapRequired } from './errors';
import { fetchAllRows } from './db';
import { trackEvent } from './events';
import type { CategoryRow } from './categories';
import { assertStudyCategory, loadStudyScope, type StudyScope } from './study-scope';
import { getEffectiveDate } from './effective-date';
import { refreshMetrics } from './metrics';
import {
  addDays,
  durationMinutes,
  isValidDateStr,
  isValidTimeStr,
  normalizeTime,
  timeToMinutes,
  todayInTimeZone,
} from '@/lib/time';
import type { ActivityDto } from '@/lib/types';

/** How many days of activities the dashboard loads up front. */
export const DASHBOARD_WINDOW_DAYS = 60;
/** How far back a user may backfill an activity. */
const MAX_BACKFILL_DAYS = 365;
const HISTORY_PAGE_DEFAULT = 100;
const HISTORY_PAGE_MAX = 200;

const COLUMNS = 'id, activity_name, start_time, end_time, activity_date, effective_date, category_id';

interface ActivityRow {
  id: number;
  activity_name: string;
  start_time: string;
  end_time: string;
  activity_date: string;
  effective_date: string | null;
  category_id: number | null;
}

const timeField = z.string().refine(isValidTimeStr, 'Use a valid time (HH:MM).');

export const createActivitySchema = z.object({
  /** Ignored: a session is always "study on <subject>", so the name is the subject's name. */
  activity_name: z.string().trim().max(200).optional(),
  start_time: timeField,
  end_time: timeField,
  /** The study subject. Required. */
  category_id: z.number().int().positive('Pick a subject.'),
  /** The day the user is logging into. Optional; defaults to their current effective date. */
  target_date: z.string().refine(isValidDateStr, 'Invalid date.').optional(),
});

export const updateActivitySchema = z.object({
  activity_name: z.string().trim().max(200).optional(),
  start_time: timeField,
  end_time: timeField,
  category_id: z.number().int().positive('Pick a subject.'),
});

function assertTimesDiffer(start: string, end: string) {
  if (timeToMinutes(start) === timeToMinutes(end)) {
    throw badRequest('Start and end time cannot be the same.');
  }
}

export function toActivityDto(row: ActivityRow, categories: Map<number, CategoryRow>): ActivityDto {
  const cat = row.category_id !== null ? categories.get(row.category_id) : undefined;
  return {
    id: row.id,
    activity_name: row.activity_name,
    start_time: row.start_time,
    end_time: row.end_time,
    activity_date: row.activity_date,
    effective_date: row.effective_date,
    category_id: row.category_id,
    category: cat ? { id: cat.id, name: cat.name, color: cat.color } : null,
  };
}


export async function createActivity(ctx: Ctx, input: unknown): Promise<ActivityDto> {
  const parsed = createActivitySchema.safeParse(input);
  if (!parsed.success) throw badRequest(parsed.error.issues[0]?.message ?? 'Invalid activity.');
  const data = parsed.data;
  assertTimesDiffer(data.start_time, data.end_time);

  // SECURITY: a category_id that is not the caller's study subject is rejected, not stored.
  const category = assertStudyCategory(await loadStudyScope(ctx), data.category_id);

  const today = todayInTimeZone(ctx.timeZone, ctx.now);
  let effectiveDate: string;
  if (data.target_date) {
    // The current study day may be tomorrow's date after "End day".
    const latest = (await getEffectiveDate(ctx)).effectiveDate;
    if (data.target_date > (latest > today ? latest : today)) throw badRequest("You can't log activities in the future.");
    if (data.target_date < addDays(today, -MAX_BACKFILL_DAYS)) {
      throw badRequest('That date is too far in the past.');
    }
    effectiveDate = data.target_date;
  } else {
    effectiveDate = (await getEffectiveDate(ctx)).effectiveDate;
  }

  const row = unwrapRequired(
    'activity.create',
    await ctx.supabase
      .from('loggedactivity')
      .insert({
        user_id: ctx.userId,
        activity_name: category.name,
        start_time: normalizeTime(data.start_time),
        end_time: normalizeTime(data.end_time),
        category_id: category.id,
        effective_date: effectiveDate,
      })
      .select(COLUMNS)
      .single()
  ) as ActivityRow;

  await refreshMetrics(ctx, { affectedDates: [effectiveDate] });
  trackEvent(ctx.supabase, 'session_completed', { minutes: Math.max(0, durationMinutes(row.start_time, row.end_time)) });

  return toActivityDto(row, new Map([[category.id, category]]));
}

export async function updateActivity(ctx: Ctx, activityId: number, input: unknown): Promise<ActivityDto> {
  if (!Number.isInteger(activityId) || activityId <= 0) throw badRequest('Invalid activity.');
  const parsed = updateActivitySchema.safeParse(input);
  if (!parsed.success) throw badRequest(parsed.error.issues[0]?.message ?? 'Invalid activity.');
  const data = parsed.data;
  assertTimesDiffer(data.start_time, data.end_time);

  const category = assertStudyCategory(await loadStudyScope(ctx), data.category_id);

  const row = unwrap(
    'activity.update',
    await ctx.supabase
      .from('loggedactivity')
      .update({
        activity_name: category.name,
        start_time: normalizeTime(data.start_time),
        end_time: normalizeTime(data.end_time),
        category_id: category.id,
      })
      .eq('id', activityId)
      .eq('user_id', ctx.userId)
      .select(COLUMNS)
      .maybeSingle()
  ) as ActivityRow | null;
  if (!row) throw notFound('Activity not found.');

  await refreshMetrics(ctx, row.effective_date ? { affectedDates: [row.effective_date] } : {});
  return toActivityDto(row, new Map([[category.id, category]]));
}

export async function deleteActivity(ctx: Ctx, activityId: number): Promise<void> {
  if (!Number.isInteger(activityId) || activityId <= 0) throw badRequest('Invalid activity.');
  const row = unwrap(
    'activity.delete',
    await ctx.supabase
      .from('loggedactivity')
      .delete()
      .eq('id', activityId)
      .eq('user_id', ctx.userId)
      .select('effective_date')
      .maybeSingle()
  ) as { effective_date: string | null } | null;
  if (!row) throw notFound('Activity not found.');
  await refreshMetrics(ctx, row.effective_date ? { affectedDates: [row.effective_date] } : {});
}

/** Study sessions with effective_date between `from` and `to` (inclusive), oldest first. */
export async function listActivitiesBetween(
  ctx: Ctx,
  from: string,
  to: string,
  knownScope?: StudyScope
): Promise<ActivityDto[]> {
  const scope = knownScope ?? (await loadStudyScope(ctx));
  const ids = [...scope.categories.keys()];
  if (ids.length === 0) return [];
  const rows = await fetchAllRows<ActivityRow>('activity.between', (a, b) =>
    ctx.supabase
      .from('loggedactivity')
      .select(COLUMNS)
      .eq('user_id', ctx.userId)
      .in('category_id', ids)
      .gte('effective_date', from)
      .lte('effective_date', to)
      .order('effective_date', { ascending: true })
      .order('start_time', { ascending: true })
      .order('id', { ascending: true })
      .range(a, b)
  );
  return rows.map((r) => toActivityDto(r, scope.categories));
}

export async function listActivitiesForDate(ctx: Ctx, date: string): Promise<ActivityDto[]> {
  if (!isValidDateStr(date)) throw badRequest('Invalid date.');
  return listActivitiesBetween(ctx, date, date);
}

/**
 * Keyset-paginated history of study sessions, newest day first. `cursor` is
 * `"<effective_date>_<id>"` of the last item of the previous page.
 */
export async function listActivityHistory(
  ctx: Ctx,
  opts: { cursor?: string | null; limit?: number }
): Promise<{ items: ActivityDto[]; next_cursor: string | null }> {
  const limit = Math.min(Math.max(Math.trunc(opts.limit ?? HISTORY_PAGE_DEFAULT), 1), HISTORY_PAGE_MAX);
  const scope = await loadStudyScope(ctx);
  const ids = [...scope.categories.keys()];
  if (ids.length === 0) return { items: [], next_cursor: null };

  let query = ctx.supabase
    .from('loggedactivity')
    .select(COLUMNS)
    .eq('user_id', ctx.userId)
    .in('category_id', ids)
    .not('effective_date', 'is', null)
    .order('effective_date', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit + 1);

  if (opts.cursor) {
    const m = /^(\d{4}-\d{2}-\d{2})_(\d+)$/.exec(opts.cursor);
    if (!m || !isValidDateStr(m[1])) throw badRequest('Invalid cursor.');
    const [, date, id] = m;
    // (effective_date, id) < (cursor.date, cursor.id)
    query = query.or(`effective_date.lt.${date},and(effective_date.eq.${date},id.lt.${id})`);
  }

  const rows = (unwrap('activity.history', await query) ?? []) as ActivityRow[];
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  return {
    items: page.map((r) => toActivityDto(r, scope.categories)),
    next_cursor: rows.length > limit && last ? `${last.effective_date}_${last.id}` : null,
  };
}
