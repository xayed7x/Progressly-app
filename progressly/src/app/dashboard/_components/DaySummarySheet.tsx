'use client';

import { useMemo } from 'react';
import { format, parseISO } from 'date-fns';
import { Plus } from 'lucide-react';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { ProgressBar } from '@/components/ui/progress-bar';
import { StatNumber } from '@/components/ui/stat-number';
import { summarizeByCategory, totalMinutes } from '@/lib/day-summary';
import { formatClockTime, formatMinutes, clampPct } from '@/lib/format';
import { studiedMinutes } from '@/lib/study';
import { durationMinutes } from '@/lib/time';
import { defaultCategoryHexColors } from '@/lib/constants';
import type { ActivityDto, DailyChallengeMetrics } from '@/lib/types';

interface DaySummarySheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  date: string | null;
  dayNumber: number | null;
  totalDays: number;
  activities: ActivityDto[];
  isLoading: boolean;
  metric: DailyChallengeMetrics | null;
  onAddSession: (date: string) => void;
}

export function DaySummarySheet({
  open,
  onOpenChange,
  date,
  dayNumber,
  totalDays,
  activities,
  isLoading,
  metric,
  onAddSession,
}: DaySummarySheetProps) {
  const categories = useMemo(() => summarizeByCategory(activities), [activities]);
  const total = totalMinutes(categories);
  const studied = studiedMinutes(activities);
  const sorted = useMemo(
    () => [...activities].sort((a, b) => a.start_time.localeCompare(b.start_time)),
    [activities]
  );
  const pretty = date ? format(parseISO(date), 'EEE, MMM d') : '';

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title={dayNumber ? `Day ${dayNumber} of ${totalDays}` : pretty}
      description={dayNumber ? pretty : undefined}
    >
      {isLoading ? (
        <div className="space-y-3" aria-busy="true">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : activities.length === 0 ? (
        <EmptyState
          title="Nothing logged this day"
          description="If you studied and forgot to track it, you can add the session now."
          action={
            date ? (
              <Button
                onClick={() => {
                  onOpenChange(false);
                  onAddSession(date);
                }}
              >
                <Plus aria-hidden="true" />
                Add a session
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-3 gap-3">
            <StatNumber size="md" value={formatMinutes(total)} label="Tracked" />
            <StatNumber size="md" value={formatMinutes(studied)} label="Studied" accent />
            <StatNumber
              size="md"
              value={metric ? `${clampPct(metric.overall_completion_pct)}%` : '—'}
              label="Of the plan"
            />
          </div>

          <div>
            <h3 className="mb-3 text-sm font-semibold text-ink-muted">Where the time went</h3>
            <ul className="space-y-3">
              {categories.map((c) => (
                <li key={c.id}>
                  <div className="mb-1 flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2 font-medium text-ink">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: defaultCategoryHexColors[c.name] || c.color }}
                        aria-hidden="true"
                      />
                      {c.name}
                    </span>
                    <span className="tnum text-ink-muted">{formatMinutes(c.duration)}</span>
                  </div>
                  <ProgressBar
                    value={total ? (c.duration / total) * 100 : 0}
                    barClassName="bg-white/40"
                    label={`${c.name} share of the day`}
                  />
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="mb-2 text-sm font-semibold text-ink-muted">Sessions</h3>
            <ul className="divide-y divide-white/[0.06]">
              {sorted.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <span className="min-w-0 truncate font-medium text-ink">{a.activity_name}</span>
                  <span className="tnum shrink-0 text-ink-muted">
                    {formatClockTime(a.start_time)} · {formatMinutes(durationMinutes(a.start_time, a.end_time))}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          {date && (
            <Button
              variant="secondary"
              className="w-full"
              onClick={() => {
                onOpenChange(false);
                onAddSession(date);
              }}
            >
              <Plus aria-hidden="true" />
              Add a session to this day
            </Button>
          )}
        </div>
      )}
    </BottomSheet>
  );
}
