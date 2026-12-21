'use client';

import { useMemo } from 'react';
import useSWR from 'swr';
import { ChevronRight, Flame } from 'lucide-react';
import { fetcher } from '@/lib/fetcher';
import { addDays } from '@/lib/time';
import { clampPct } from '@/lib/format';
import { cellState } from './HundredDayGrid';
import type { ChallengeView, DailyChallengeMetrics } from '@/lib/types';
import { cn } from '@/lib/utils';

interface StreakStripProps {
  challenge: ChallengeView | null;
  effectiveDate: string;
  streak: number;
  onOpenAll: () => void;
}

const WEEKDAY = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/** The last 7 days as squares; tapping opens the full 100-day grid. */
export function StreakStrip({ challenge, effectiveDate, streak, onOpenAll }: StreakStripProps) {
  const { data: metrics } = useSWR<DailyChallengeMetrics[]>(
    challenge ? `/api/challenges/${challenge.id}/metrics` : null,
    fetcher
  );

  const days = useMemo(() => {
    if (!challenge) return [];
    const byDate = new Map((metrics ?? []).map((m) => [m.date, m]));
    return Array.from({ length: 7 }, (_, i) => {
      const date = addDays(effectiveDate, i - 6);
      const inSprint = date >= challenge.start_date && date <= challenge.end_date;
      const pct = clampPct(byDate.get(date)?.overall_completion_pct ?? 0);
      const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
      return { date, inSprint, weekday, state: inSprint ? cellState(date, effectiveDate, pct, challenge.success_threshold) : 'future' as const, pct };
    });
  }, [challenge, metrics, effectiveDate]);

  if (!challenge) return null;

  return (
    <button
      type="button"
      onClick={onOpenAll}
      aria-label={`Last 7 days. ${streak} day streak. Open all ${challenge.duration_days} days`}
      className="flex w-full items-center gap-4 rounded-3xl bg-surface px-5 py-4 text-left shadow-[inset_0_0_0_1px_var(--line)] transition-colors hover:bg-surface/70"
    >
      <span className="flex shrink-0 items-center gap-1.5 text-sm font-bold text-ink">
        <Flame className={cn('h-5 w-5', streak > 0 ? 'text-accent' : 'text-ink-muted')} aria-hidden="true" />
        <span className="tnum">{streak}</span>
      </span>
      <span className="flex min-w-0 flex-1 justify-between gap-1.5" aria-hidden="true">
        {days.map((d) => (
          <span key={d.date} className="flex flex-1 flex-col items-center gap-1">
            <span
              className={cn(
                'h-7 w-full max-w-9 rounded-lg',
                d.state === 'done' && 'bg-accent',
                d.state === 'partial' && 'bg-accent/35',
                d.state === 'missed' && 'bg-white/[0.09]',
                d.state === 'today' && 'bg-accent/10 ring-2 ring-inset ring-accent',
                d.state === 'future' && 'shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]'
              )}
            />
            <span className="text-[10px] font-semibold text-ink-muted">{WEEKDAY[d.weekday]}</span>
          </span>
        ))}
      </span>
      <ChevronRight className="h-5 w-5 shrink-0 text-ink-muted" aria-hidden="true" />
    </button>
  );
}
