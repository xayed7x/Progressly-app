'use client';

import { useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { ActivityReadWithCategory } from '@/lib/types';
import { formatMinutes } from '@/lib/format';
import { durationMinutes } from '@/lib/time';
import { cn } from '@/lib/utils';
import ActivityList from './ActivityList';

interface TodayTimelineProps {
  activities: ActivityReadWithCategory[];
  optimisticActivities: ActivityReadWithCategory[];
  isLoading: boolean;
  onActivityUpdated: () => void;
  onStartTimer: () => void;
}

function totalOf(list: ActivityReadWithCategory[]): number {
  let t = 0;
  for (const a of list) {
    try {
      t += Math.max(0, durationMinutes(a.start_time, a.end_time));
    } catch {
      /* skip malformed */
    }
  }
  return t;
}

/** Collapsed by default: one line with the count and total; tap to open the full timeline. */
export function TodayTimeline({ activities, optimisticActivities, isLoading, onActivityUpdated }: TodayTimelineProps) {
  const [open, setOpen] = useState(false);

  const sorted = useMemo(() => {
    const all = [...optimisticActivities, ...activities];
    return all.sort((a, b) => {
      const ta = new Date(a.activity_date.split('T')[0] + 'T' + a.start_time).getTime();
      const tb = new Date(b.activity_date.split('T')[0] + 'T' + b.start_time).getTime();
      return ta - tb;
    });
  }, [activities, optimisticActivities]);

  const total = useMemo(() => totalOf(sorted), [sorted]);
  const n = sorted.length;

  return (
    <section aria-labelledby="timeline-heading" className="rounded-3xl bg-surface shadow-[inset_0_0_0_1px_var(--line)]">
      <h2 id="timeline-heading" className="m-0">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls="timeline-panel"
          disabled={isLoading || n === 0}
          className="flex min-h-[56px] w-full items-center justify-between gap-3 rounded-3xl px-5 text-left disabled:cursor-default"
        >
          <span className="text-[15px] font-bold text-ink">Today&apos;s sessions</span>
          <span className="tnum flex items-center gap-2 text-sm text-ink-muted">
            {n === 0 ? (
              'None yet'
            ) : (
              <>
                {n} · <span className="font-bold text-ink">{formatMinutes(total)}</span>
              </>
            )}
            {n > 0 && (
              <ChevronDown className={cn('h-4 w-4 transition-transform', open && 'rotate-180')} aria-hidden="true" />
            )}
          </span>
        </button>
      </h2>
      {open && n > 0 && (
        <div id="timeline-panel" className="px-5 pb-3 pt-1">
          <ActivityList activities={sorted} onActivityUpdated={onActivityUpdated} />
        </div>
      )}
    </section>
  );
}
