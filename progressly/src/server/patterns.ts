import 'server-only';
/**
 * Behaviour-pattern detection (server only). Ported from the old browser-side
 * patternService: the browser no longer touches tables.
 *
 * NOTE: nothing calls runPatternDetection yet. The UI that would show patterns
 * (PatternInsights) is intentionally not rendered until the feature is finished.
 */
import type { Ctx } from './context';
import { dbError } from './errors';
import { durationMinutes } from '@/lib/time';
import type {
  BehaviorPattern,
  PatternType,
  WeakDayPatternData,
  StrongTimePatternData,
  RecoverySpeedPatternData,
  FailureTriggerPatternData,
  DailyChallengeMetrics,
  ActivityReadWithCategory,
} from '@/lib/types';

type PatternData =
  | WeakDayPatternData
  | StrongTimePatternData
  | RecoverySpeedPatternData
  | FailureTriggerPatternData;

/** All detected patterns for a challenge (RLS ensures it is the caller's). */
export async function getPatterns(
  ctx: Ctx,
  challengeId: string,
  minConfidence: number = 50
): Promise<BehaviorPattern[]> {
  const { data, error } = await ctx.supabase
    .from('behavior_patterns')
    .select('*')
    .eq('challenge_id', challengeId)
    .gte('confidence_score', minConfidence)
    .order('confidence_score', { ascending: false });
  if (error) throw dbError('patterns.list', error);
  return (data ?? []) as BehaviorPattern[];
}

async function savePattern(
  ctx: Ctx,
  challengeId: string,
  patternType: PatternType,
  patternData: PatternData,
  confidenceScore: number
): Promise<void> {
  const { data: existing } = await ctx.supabase
    .from('behavior_patterns')
    .select('id')
    .eq('challenge_id', challengeId)
    .eq('pattern_type', patternType)
    .maybeSingle();

  const confidence = Math.round(confidenceScore);
  const result = existing
    ? await ctx.supabase
        .from('behavior_patterns')
        .update({
          pattern_data: patternData,
          confidence_score: confidence,
          last_updated: new Date().toISOString(),
        })
        .eq('id', existing.id)
    : await ctx.supabase.from('behavior_patterns').insert({
        challenge_id: challengeId,
        pattern_type: patternType,
        pattern_data: patternData,
        confidence_score: confidence,
      });
  if (result.error) throw dbError('patterns.save', result.error);
}

/** Weakest day of the week (needs >= 3 samples and < 70% average). */
export async function detectWeakDays(
  ctx: Ctx,
  challengeId: string,
  metrics: DailyChallengeMetrics[]
): Promise<void> {
  const byDay: Record<string, number[]> = {
    Sunday: [], Monday: [], Tuesday: [], Wednesday: [], Thursday: [], Friday: [], Saturday: [],
  };
  for (const m of metrics) {
    if (m.day_of_week && byDay[m.day_of_week] && m.overall_completion_pct !== null) {
      byDay[m.day_of_week].push(Number(m.overall_completion_pct));
    }
  }

  const averages: [string, number, number][] = [];
  for (const [day, values] of Object.entries(byDay)) {
    if (values.length >= 3) {
      averages.push([day, values.reduce((a, b) => a + b, 0) / values.length, values.length]);
    }
  }
  if (averages.length === 0) return;

  averages.sort((a, b) => a[1] - b[1]);
  const [day, avg, sample] = averages[0];
  if (avg < 70) {
    const data: WeakDayPatternData = { day, avg_completion: Math.round(avg), sample_size: sample };
    await savePattern(ctx, challengeId, 'weak_day', data, Math.min(sample * 10, 100));
  }
}

/** Time-of-day block with the most focused work/study time (needs >= 5 sessions). */
export async function detectStrongTimeBlocks(
  ctx: Ctx,
  challengeId: string,
  activities: ActivityReadWithCategory[]
): Promise<void> {
  const focus = ['Study', 'Work', 'Deep Work', 'Coding', 'Writing'];
  const focusActivities = activities.filter(
    (a) => a.category && focus.some((c) => a.category!.name.toLowerCase().includes(c.toLowerCase()))
  );

  const blocks: Record<string, number[]> = {
    'Early Morning (6-9am)': [],
    'Morning (9am-12pm)': [],
    'Afternoon (12-3pm)': [],
    'Late Afternoon (3-6pm)': [],
    'Evening (6-9pm)': [],
    'Night (9pm-12am)': [],
  };
  for (const a of focusActivities) {
    const hour = parseInt(a.start_time.split(':')[0], 10);
    let name = '';
    if (hour >= 6 && hour < 9) name = 'Early Morning (6-9am)';
    else if (hour >= 9 && hour < 12) name = 'Morning (9am-12pm)';
    else if (hour >= 12 && hour < 15) name = 'Afternoon (12-3pm)';
    else if (hour >= 15 && hour < 18) name = 'Late Afternoon (3-6pm)';
    else if (hour >= 18 && hour < 21) name = 'Evening (6-9pm)';
    else name = 'Night (9pm-12am)';
    blocks[name].push(durationMinutes(a.start_time, a.end_time));
  }

  let best: StrongTimePatternData | null = null;
  for (const [block, durations] of Object.entries(blocks)) {
    if (durations.length < 5) continue;
    const avg = durations.reduce((a, b) => a + b, 0) / durations.length;
    const score = avg * durations.length;
    if (!best || score > best.productivity_score) {
      best = {
        time_block: block,
        avg_duration: Math.round(avg),
        session_count: durations.length,
        productivity_score: Math.round(score),
      };
    }
  }
  if (best) {
    await savePattern(ctx, challengeId, 'strong_time', best, Math.min(best.session_count * 8, 100));
  }
}

/** How many days a user typically stays down after a miss (< 50%). */
export async function calculateRecoverySpeed(
  ctx: Ctx,
  challengeId: string,
  metrics: DailyChallengeMetrics[]
): Promise<void> {
  const sorted = [...metrics].sort((a, b) => a.date.localeCompare(b.date));
  const gaps: number[] = [];
  let misses = 0;
  for (const m of sorted) {
    if (Number(m.overall_completion_pct) < 50) misses++;
    else {
      if (misses > 0) gaps.push(misses);
      misses = 0;
    }
  }
  if (gaps.length === 0) return;

  const avg = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  const data: RecoverySpeedPatternData = {
    avg_days_to_recover: Math.round(avg * 10) / 10,
    fastest: Math.min(...gaps),
    slowest: Math.max(...gaps),
    recovery_count: gaps.length,
  };
  await savePattern(ctx, challengeId, 'recovery_speed', data, Math.min(gaps.length * 15, 100));
}

/** Day of week that most often has a low-completion day. */
export async function detectFailureTriggers(
  ctx: Ctx,
  challengeId: string,
  metrics: DailyChallengeMetrics[]
): Promise<void> {
  const low = metrics.filter((m) => Number(m.overall_completion_pct) < 50);
  if (low.length < 3) return;

  const count: Record<string, number> = {};
  for (const m of low) {
    if (m.day_of_week) count[m.day_of_week] = (count[m.day_of_week] ?? 0) + 1;
  }
  const top = Object.entries(count).sort((a, b) => b[1] - a[1])[0];
  if (!top || top[1] < 3) return;

  const data: FailureTriggerPatternData = {
    trigger_type: 'day_of_week',
    value: top[0],
    occurrence_count: top[1],
    total_low_days: low.length,
  };
  await savePattern(ctx, challengeId, 'failure_trigger', data, Math.min((top[1] / low.length) * 100, 100));
}

export async function runPatternDetection(
  ctx: Ctx,
  challengeId: string,
  metrics: DailyChallengeMetrics[],
  activities: ActivityReadWithCategory[]
): Promise<BehaviorPattern[]> {
  await Promise.all([
    detectWeakDays(ctx, challengeId, metrics),
    detectStrongTimeBlocks(ctx, challengeId, activities),
    calculateRecoverySpeed(ctx, challengeId, metrics),
    detectFailureTriggers(ctx, challengeId, metrics),
  ]);
  return getPatterns(ctx, challengeId);
}
