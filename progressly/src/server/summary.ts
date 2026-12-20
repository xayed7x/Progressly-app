import 'server-only';
import type { Ctx } from './context';
import { badRequest } from './errors';
import { isValidDateStr, todayInTimeZone } from '@/lib/time';
import { summarizeByCategory } from '@/lib/day-summary';
import { listActivitiesForDate } from './activities';

/** Time per category for one effective day (includes "Uncategorized"). */
export async function getDailySummary(ctx: Ctx, requested: string) {
  const date = requested === 'today' ? todayInTimeZone(ctx.timeZone, ctx.now) : requested;
  if (!isValidDateStr(date)) throw badRequest('Invalid date.');
  const activities = await listActivitiesForDate(ctx, date);
  const items = summarizeByCategory(activities);
  const total = items.reduce((s, i) => s + i.duration, 0);
  return {
    date,
    total_minutes: total,
    // Overlapping entries can add up to more than 24h; we report it instead of silently rescaling.
    exceeds_24h: total > 24 * 60,
    items: items.map((i) => ({
      category_id: i.id,
      category_name: i.name,
      category_color: i.color,
      total_duration_minutes: i.duration,
    })),
  };
}
