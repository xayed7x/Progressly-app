'use client';

import { useMemo } from 'react';
import { BookOpen } from 'lucide-react';
import type { ActivityReadWithCategory } from '@/lib/types';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import { Button } from '@/components/ui/button';
import { formatMinutes } from '@/lib/format';
import { durationMinutes } from '@/lib/time';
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

export function TodayTimeline({
  activities,
  optimisticActivities,
  isLoading,
  onActivityUpdated,
  onStartTimer,
}: TodayTimelineProps) {
  const sorted = useMemo(() => {
    const all = [...optimisticActivities, ...activities];
    return all.sort((a, b) => {
      const ta = new Date(a.activity_date.split('T')[0] + 'T' + a.start_time).getTime();
      const tb = new Date(b.activity_date.split('T')[0] + 'T' + b.start_time).getTime();
      return ta - tb;
    });
  }, [activities, optimisticActivities]);

  const total = useMemo(() => totalOf(sorted), [sorted]);

  return (
    <section aria-labelledby="timeline-heading">
      <div className="mb-3 flex items-end justify-between">
        <h2 id="timeline-heading" className="text-lg font-bold text-ink">
          Today&apos;s timeline
        </h2>
        {!isLoading && sorted.length > 0 && (
          <p className="tnum text-sm text-ink-muted">
            <span className="font-bold text-ink">{formatMinutes(total)}</span> tracked
          </p>
        )}
      </div>

      {isLoading ? (
        <div className="space-y-3" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      ) : sorted.length === 0 ? (
        <div className="rounded-3xl bg-surface shadow-[inset_0_0_0_1px_var(--line)]">
          <EmptyState
            icon={<BookOpen aria-hidden="true" />}
            title="Your day is a blank page"
            description="Start a focus session and it will show up here, one block at a time."
            action={
              <Button onClick={onStartTimer} variant="secondary">
                Start studying
              </Button>
            }
          />
        </div>
      ) : (
        <ActivityList activities={sorted} onActivityUpdated={onActivityUpdated} />
      )}
    </section>
  );
}
