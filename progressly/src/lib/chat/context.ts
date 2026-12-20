/**
 * Builds the DATA block that is sent to the AI coach. Pure: takes plain data in,
 * returns text. Compact on purpose - no raw activity dump.
 */
import { addDays, weekdayName } from '@/lib/time';
import type { ChallengeView, ChallengeStats, DailyChallengeMetrics } from '@/lib/types';
import type { CategoryTotal } from '@/lib/day-summary';

export const CONTEXT_RECENT_DAYS = 7;
export const CONTEXT_SUMMARY_DAYS = 14;

export interface CoachContextInput {
  timeZone: string;
  /** User's calendar date. */
  today: string;
  /** Wake-to-wake day currently being lived. */
  effectiveDate: string;
  challenge: ChallengeView | null;
  stats: ChallengeStats | null;
  /** Metrics rows (any order); only the recent ones are used. */
  metrics: DailyChallengeMetrics[];
  /** Per-category totals by effective date (minutes). Days with no activity may be absent. */
  dailyTotals: Record<string, CategoryTotal[]>;
  goals: string[];
  targets: { category_name: string; target_hours: number }[];
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const fmtMinutes = (m: number) => {
  const h = Math.floor(m / 60);
  const min = Math.round(m % 60);
  if (h === 0) return `${min}m`;
  return min === 0 ? `${h}h` : `${h}h ${min}m`;
};

function formatCommitment(c: ChallengeView['commitments'][number]): string {
  const target = c.target === 'complete' ? 'complete it' : `${c.target} ${c.unit ?? 'hours'}`;
  const freq =
    c.frequency === 'weekly' && c.daysOfWeek?.length
      ? `weekly (${c.daysOfWeek.map((d) => DAY_NAMES[d] ?? String(d)).join(', ')})`
      : c.frequency;
  return `• ${c.habit} - ${target}, ${freq} [category: ${c.category}]`;
}

function dayLine(date: string, totals: CategoryTotal[] | undefined): string {
  const label = `${date} (${weekdayName(date)})`;
  if (!totals || totals.length === 0) return `${label}: nothing logged`;
  const total = totals.reduce((s, t) => s + t.duration, 0);
  const parts = totals.map((t) => `${t.name} ${fmtMinutes(t.duration)}`).join(', ');
  return `${label}: ${fmtMinutes(total)} total - ${parts}`;
}

export function buildCoachContext(input: CoachContextInput): string {
  const { today, effectiveDate, challenge, stats, metrics, dailyTotals, goals, targets } = input;
  const lines: string[] = [];

  lines.push('--- DATA ABOUT THE USER (the only facts you may rely on) ---');
  lines.push(`Today's date (user's timezone ${input.timeZone}): ${today} (${weekdayName(today)})`);
  if (effectiveDate !== today) lines.push(`The day the user is currently logging for: ${effectiveDate}`);

  // ---- challenge ----
  lines.push('', '## Challenge');
  if (!challenge) {
    lines.push('The user has no active challenge.');
  } else if (challenge.state === 'completed') {
    lines.push(
      `The challenge "${challenge.name}" is COMPLETE (all ${challenge.duration_days} days, ${challenge.start_date} to ${challenge.end_date}). The user has not started a new one yet.`
    );
  } else {
    lines.push(
      `Name: ${challenge.name}`,
      `Day ${challenge.progress.dayNumber} of ${challenge.duration_days} (${challenge.progress.daysRemaining} days remaining)`,
      `Success threshold: a day counts as a success at ${challenge.success_threshold}% completion`
    );
    if (challenge.identity_statement) lines.push(`Identity statement: ${challenge.identity_statement}`);
    if (challenge.why_statement) lines.push(`Their "why": ${challenge.why_statement}`);
    if (challenge.obstacle_prediction) lines.push(`Obstacle they expect: ${challenge.obstacle_prediction}`);
    lines.push('Daily commitments:');
    lines.push(...challenge.commitments.map(formatCommitment));
  }
  if (challenge && stats) {
    lines.push(
      `Current streak: ${stats.current_streak} day(s). Longest streak: ${stats.longest_streak} day(s).`,
      `Consistency so far: ${stats.cumulative_consistency_rate}%. Diligence so far: ${stats.cumulative_diligence_rate}%.`
    );
  }

  // ---- today ----
  lines.push('', `## Today's progress (${effectiveDate})`);
  const todayMetrics = metrics.find((m) => m.date === effectiveDate);
  if (challenge && challenge.state === 'active') {
    if (todayMetrics) {
      lines.push(`Overall completion: ${Math.round(Number(todayMetrics.overall_completion_pct))}%`);
      for (const c of challenge.commitments) {
        const status = todayMetrics.commitments_status?.[c.id] ?? todayMetrics.commitments_status?.[c.habit];
        if (status && typeof status === 'object' && 'status' in status) {
          const pct = status.completion_pct == null ? '' : ` (${Math.round(status.completion_pct)}%)`;
          lines.push(`• ${c.habit}: ${String(status.status).replace(/_/g, ' ')}${pct}`);
        }
      }
    } else {
      lines.push('Nothing counted toward the commitments yet today.');
    }
  }
  lines.push(dayLine(effectiveDate, dailyTotals[effectiveDate]));

  // ---- last 7 days ----
  lines.push('', `## Last ${CONTEXT_RECENT_DAYS} days (completion %)`);
  if (challenge) {
    for (let i = CONTEXT_RECENT_DAYS; i >= 1; i--) {
      const date = addDays(effectiveDate, -i);
      if (date < challenge.start_date) continue;
      const m = metrics.find((x) => x.date === date);
      const pct = m ? `${Math.round(Number(m.overall_completion_pct))}%` : 'no data (counts as a miss)';
      const mood = m?.mood ? `, mood ${m.mood}` : '';
      lines.push(`${date} (${weekdayName(date)}): ${pct}${mood}`);
    }
  } else {
    lines.push('No challenge, so no completion data.');
  }

  // ---- goals / targets ----
  lines.push('', '## Goals');
  lines.push(...(goals.length ? goals.map((g) => `• ${g}`) : ['None set.']));
  lines.push('', '## Daily time targets');
  lines.push(...(targets.length ? targets.map((t) => `• ${t.category_name}: ${t.target_hours}h/day`) : ['None set.']));

  // ---- compact per-day time summary ----
  lines.push('', `## Time per category, last ${CONTEXT_SUMMARY_DAYS} days`);
  for (let i = CONTEXT_SUMMARY_DAYS - 1; i >= 0; i--) {
    const date = addDays(effectiveDate, -i);
    lines.push(dayLine(date, dailyTotals[date]));
  }

  return lines.join('\n');
}
