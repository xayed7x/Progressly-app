import 'server-only';
import { z } from 'zod';
import type { Ctx } from './context';
import { badRequest, notFound, unwrap } from './errors';
import { fetchAllRows } from './db';
import { dateRange, diffDays, todayInTimeZone, weekdayName, isValidDateStr } from '@/lib/time';
import {
  computeDayProgress,
  deriveDayFields,
  DEFAULT_SUCCESS_THRESHOLD,
  currentStreak,
  longestStreak,
} from '@/lib/challenge';
import type { Challenge, ChallengeStats, DailyChallengeMetrics } from '@/lib/types';
import { getLatestTrackedChallenge, getChallengeById } from './challenges';

/**
 * daily_challenge_metrics is written ONLY here (server side).
 *
 * Strategy: recompute from the source of truth (logged activities) instead of
 * adding/subtracting deltas. That makes create / edit / delete / category
 * rename / commitment edit all converge on the same, correct numbers, and
 * running it twice changes nothing.
 */

interface MetricsActivityRow {
  effective_date: string;
  start_time: string;
  end_time: string;
  category_id: number | null;
}

export async function listMetrics(ctx: Ctx, challengeId: string): Promise<DailyChallengeMetrics[]> {
  const rows = await fetchAllRows<DailyChallengeMetrics>('metrics.list', (from, to) =>
    ctx.supabase
      .from('daily_challenge_metrics')
      .select('*')
      .eq('challenge_id', challengeId)
      .order('date', { ascending: true })
      .range(from, to)
  );
  return rows;
}

const WRITTEN_FIELDS = [
  'day_number',
  'commitments_status',
  'overall_completion_pct',
  'consistency_score',
  'diligence_score',
  'cumulative_consistency_rate',
  'cumulative_diligence_rate',
  'consecutive_completion_streak',
  'days_since_last_miss',
  'is_recovery_day',
  'day_of_week',
] as const;

function sameRow(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  return WRITTEN_FIELDS.every((f) => JSON.stringify(normalize(a[f])) === JSON.stringify(normalize(b[f])));
}
function normalize(v: unknown): unknown {
  return typeof v === 'string' && v.trim() !== '' && !Number.isNaN(Number(v)) ? Number(v) : v;
}

/**
 * Recomputes every day of the challenge up to the user's today.
 * Days with no logged activity and no existing row are left without a row
 * (= a miss). `forceDates` guarantees a row exists for those days.
 */
export async function recalculateChallengeMetrics(
  ctx: Ctx,
  challenge: Challenge,
  opts: { forceDates?: string[] } = {}
): Promise<void> {
  const today = todayInTimeZone(ctx.timeZone, ctx.now);
  const start = challenge.start_date;
  const end = challenge.end_date < today ? challenge.end_date : today;
  if (diffDays(start, end) < 0) return;

  const [activities, categories, existing] = await Promise.all([
    fetchAllRows<MetricsActivityRow>('metrics.activities', (from, to) =>
      ctx.supabase
        .from('loggedactivity')
        .select('effective_date, start_time, end_time, category_id')
        .eq('user_id', ctx.userId)
        .gte('effective_date', start)
        .lte('effective_date', end)
        .order('id', { ascending: true })
        .range(from, to)
    ),
    ctx.supabase.from('category').select('id, name').eq('user_id', ctx.userId),
    listMetrics(ctx, challenge.id),
  ]);

  const categoryNames = new Map(
    ((unwrap('metrics.categories', categories) ?? []) as { id: number; name: string }[]).map((c) => [
      c.id,
      c.name,
    ])
  );

  const byDate = new Map<string, MetricsActivityRow[]>();
  for (const a of activities) {
    const list = byDate.get(a.effective_date) ?? [];
    list.push(a);
    byDate.set(a.effective_date, list);
  }
  const existingByDate = new Map(existing.map((r) => [r.date, r]));
  const forced = new Set(opts.forceDates ?? []);

  const days = dateRange(start, end).filter(
    (d) => byDate.has(d) || existingByDate.has(d) || forced.has(d)
  );
  if (days.length === 0) return;

  const threshold = Number(challenge.success_threshold ?? DEFAULT_SUCCESS_THRESHOLD);

  // 1. Per-day progress from the activities.
  const computed = days.map((date) => {
    const progress = computeDayProgress(
      challenge.commitments ?? [],
      (byDate.get(date) ?? []).map((a) => ({
        start_time: a.start_time,
        end_time: a.end_time,
        category_id: a.category_id,
        category_name: a.category_id !== null ? categoryNames.get(a.category_id) ?? null : null,
      })),
      date
    );
    return { date, progress };
  });

  // 2. Cumulative / streak columns across calendar days (missing day = miss).
  const derived = new Map(
    deriveDayFields(
      computed.map(({ date, progress }) => ({
        date,
        overall_completion_pct: progress.overallPct,
        consistency_score: progress.consistency,
        diligence_score: progress.diligence,
      })),
      threshold,
      start
    ).map((d) => [d.date, d])
  );

  // 3. Write only rows whose values changed.
  const nowIso = ctx.now.toISOString();
  const toWrite: Record<string, unknown>[] = [];
  for (const { date, progress } of computed) {
    const d = derived.get(date)!;
    const row = {
      challenge_id: challenge.id,
      date,
      day_number: diffDays(start, date) + 1,
      commitments_status: progress.statuses,
      overall_completion_pct: progress.overallPct,
      consistency_score: progress.consistency,
      diligence_score: progress.diligence,
      cumulative_consistency_rate: d.cumulative_consistency_rate,
      cumulative_diligence_rate: d.cumulative_diligence_rate,
      consecutive_completion_streak: d.consecutive_completion_streak,
      days_since_last_miss: d.days_since_last_miss,
      is_recovery_day: d.is_recovery_day,
      day_of_week: weekdayName(date),
    };
    const prior = existingByDate.get(date);
    if (!prior || !sameRow(prior as unknown as Record<string, unknown>, row)) {
      toWrite.push({ ...row, updated_at: nowIso });
    }
  }

  if (toWrite.length > 0) {
    unwrap(
      'metrics.upsert',
      await ctx.supabase.from('daily_challenge_metrics').upsert(toWrite, { onConflict: 'challenge_id,date' }).select('id')
    );
  }
}

/**
 * Call after ANY change that can alter progress (activity created / edited /
 * deleted, category renamed or deleted, commitments edited). Never throws: a
 * metrics hiccup must not fail the user's actual action.
 */
export async function refreshMetrics(ctx: Ctx, opts: { affectedDates?: string[] } = {}): Promise<void> {
  try {
    const challenge = await getLatestTrackedChallenge(ctx);
    if (!challenge) return;
    if (opts.affectedDates && opts.affectedDates.length > 0) {
      const inRange = opts.affectedDates.some(
        (d) => d >= challenge.start_date && d <= challenge.end_date
      );
      if (!inRange) return;
    }
    await recalculateChallengeMetrics(ctx, challenge);
  } catch (error) {
    console.error('[metrics] refresh failed', {
      userId: ctx.userId,
      code: (error as { code?: string }).code ?? 'unknown',
    });
  }
}

/** Live headline numbers for the dashboard / AI context (calendar-day based). */
export function computeChallengeStats(
  challenge: Pick<Challenge, 'start_date' | 'end_date' | 'success_threshold'>,
  metrics: DailyChallengeMetrics[],
  asOf: string
): ChallengeStats {
  const threshold = Number(challenge.success_threshold ?? DEFAULT_SUCCESS_THRESHOLD);
  const upto = asOf < challenge.end_date ? asOf : challenge.end_date;
  const points = metrics.map((m) => ({
    date: m.date,
    overall_completion_pct: Number(m.overall_completion_pct),
  }));
  const elapsed = Math.max(diffDays(challenge.start_date, upto) + 1, 0);
  const rows = metrics.filter((m) => m.date >= challenge.start_date && m.date <= upto);
  const consistentDays = rows.filter((m) => Number(m.consistency_score) > 0).length;
  const diligenceSum = rows.reduce((sum, m) => sum + Number(m.diligence_score ?? 0), 0);

  return {
    current_streak: currentStreak(points, threshold, upto),
    longest_streak: longestStreak(points, threshold, challenge.start_date, upto),
    // Days with no row count as not consistent / 0% diligence.
    cumulative_consistency_rate: elapsed > 0 ? Math.round((consistentDays / elapsed) * 1000) / 10 : 0,
    cumulative_diligence_rate: elapsed > 0 ? Math.round((diligenceSum / elapsed) * 10) / 10 : 0,
  };
}

const reviewSchema = z.object({
  date: z.string().refine(isValidDateStr, 'Invalid date.'),
  mood: z.enum(['great', 'good', 'okay', 'bad', 'terrible']).nullish(),
  energy_level: z.number().int().min(1).max(5).nullish(),
  notes: z.string().trim().max(2000).nullish(),
});

/** End-of-day review: store mood/energy/notes, then recompute the day from activities. */
export async function saveDayReview(
  ctx: Ctx,
  challengeId: string,
  input: unknown
): Promise<DailyChallengeMetrics | null> {
  const parsed = reviewSchema.safeParse(input);
  if (!parsed.success) throw badRequest(parsed.error.issues[0]?.message ?? 'Invalid review.');
  const { date, mood, energy_level, notes } = parsed.data;

  const challenge = await getChallengeById(ctx, challengeId);
  if (!challenge) throw notFound('Challenge not found.');

  const today = todayInTimeZone(ctx.timeZone, ctx.now);
  if (date < challenge.start_date || date > challenge.end_date || date > today) {
    throw badRequest('That day is outside your challenge.');
  }

  await recalculateChallengeMetrics(ctx, challenge, { forceDates: [date] });

  const patch: Record<string, unknown> = { updated_at: ctx.now.toISOString() };
  if (mood !== undefined) patch.mood = mood;
  if (energy_level !== undefined) patch.energy_level = energy_level;
  if (notes !== undefined) patch.notes = notes && notes.length > 0 ? notes : null;

  const updated = unwrap(
    'metrics.review',
    await ctx.supabase
      .from('daily_challenge_metrics')
      .update(patch)
      .eq('challenge_id', challengeId)
      .eq('date', date)
      .select('*')
      .maybeSingle()
  );
  return (updated as DailyChallengeMetrics | null) ?? null;
}
