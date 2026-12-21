'use client';

import { useMemo } from 'react';
import useSWR from 'swr';
import { Target } from 'lucide-react';
import { fetcher } from '@/lib/fetcher';
import { dateRange } from '@/lib/time';
import { clampPct } from '@/lib/format';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import type { ChallengeView, DailyChallengeMetrics } from '@/lib/types';
import { cn } from '@/lib/utils';

interface HundredDayGridProps {
  challenge: ChallengeView | null;
  /** The day being lived now (YYYY-MM-DD). */
  effectiveDate: string;
  onSelectDay: (date: string, dayNumber: number) => void;
  onStartChallenge: () => void;
  /** Inside a sheet: no card chrome. */
  bare?: boolean;
}

export type CellState = 'done' | 'partial' | 'missed' | 'today' | 'future';

/** One day's state, shared by the 100-day grid and the 7-day strip. */
export function cellState(date: string, effectiveDate: string, pct: number, threshold: number): CellState {
  if (date === effectiveDate) return 'today';
  if (date > effectiveDate) return 'future';
  if (pct >= threshold) return 'done';
  if (pct > 0) return 'partial';
  return 'missed';
}

export function HundredDayGrid({ challenge, effectiveDate, onSelectDay, onStartChallenge, bare = false }: HundredDayGridProps) {
  const shell = bare ? '' : 'rounded-3xl bg-surface p-5 shadow-[inset_0_0_0_1px_var(--line)]';
  const { data: metrics, isLoading } = useSWR<DailyChallengeMetrics[]>(
    challenge ? `/api/challenges/${challenge.id}/metrics` : null,
    fetcher
  );

  const cells = useMemo(() => {
    if (!challenge) return [];
    const byDate = new Map((metrics ?? []).map((m) => [m.date, m]));
    return dateRange(challenge.start_date, challenge.end_date)
      .slice(0, challenge.duration_days)
      .map((date, i) => {
        const pct = clampPct(byDate.get(date)?.overall_completion_pct ?? 0);
        const state = cellState(date, effectiveDate, pct, challenge.success_threshold);
        return { date, dayNumber: i + 1, pct, state };
      });
  }, [challenge, metrics, effectiveDate]);

  if (!challenge) {
    return (
      <section aria-labelledby="grid-heading" className={shell}>
        <div className="grid grid-cols-10 gap-1.5 opacity-60" aria-hidden="true">
          {Array.from({ length: 100 }, (_, i) => (
            <span key={i} className="aspect-square rounded-[5px] bg-white/[0.05]" />
          ))}
        </div>
        <h2 id="grid-heading" className="mt-5 text-lg font-bold text-ink">
          100 days. One square each.
        </h2>
        <p className="mt-1 text-sm text-ink-muted">
          A 100-day sprint turns exam prep into a streak you can see. Set a daily study target and fill a square every
          day you hit it.
        </p>
        <Button className="mt-4 w-full" onClick={onStartChallenge}>
          <Target aria-hidden="true" />
          Start your 100-day sprint
        </Button>
      </section>
    );
  }

  const doneCount = cells.filter((c) => c.state === 'done').length;

  return (
    <section aria-labelledby="grid-heading" className={shell}>
      <div className="mb-4 flex items-baseline justify-between">
        <h2 id="grid-heading" className={bare ? 'sr-only' : 'text-lg font-bold text-ink'}>
          Your {challenge.duration_days} days
        </h2>
        <p className="tnum text-sm text-ink-muted">
          <span className="font-bold text-ink">{doneCount}</span> hit
        </p>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-10 gap-1.5" aria-busy="true">
          {Array.from({ length: challenge.duration_days }, (_, i) => (
            <Skeleton key={i} className="aspect-square rounded-[5px]" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-10 gap-1.5">
          {cells.map((c) => (
            <button
              key={c.date}
              disabled={c.state === 'future'}
              onClick={() => onSelectDay(c.date, c.dayNumber)}
              aria-label={`Day ${c.dayNumber}, ${c.date}${
                c.state === 'future' ? ', upcoming' : c.state === 'today' ? ', today' : `, ${c.pct}% of the plan`
              }`}
              aria-current={c.state === 'today' ? 'date' : undefined}
              className={cn(
                'aspect-square rounded-[5px] transition-transform focus-visible:z-10 enabled:active:scale-90',
                c.state === 'done' && 'bg-accent',
                c.state === 'partial' && 'bg-accent/35',
                c.state === 'missed' && 'bg-white/[0.09]',
                c.state === 'today' && 'bg-accent/10 ring-2 ring-inset ring-accent',
                c.state === 'future' && 'bg-transparent shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]'
              )}
            />
          ))}
        </div>
      )}

      <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted" aria-label="Legend">
        <li className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-[3px] bg-accent" aria-hidden="true" />
          Plan hit
        </li>
        <li className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-[3px] bg-accent/35" aria-hidden="true" />
          Partly
        </li>
        <li className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-[3px] ring-2 ring-inset ring-accent" aria-hidden="true" />
          Today
        </li>
      </ul>
    </section>
  );
}
