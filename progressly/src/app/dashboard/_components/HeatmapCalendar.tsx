/**
 * HeatmapCalendar Component
 * GitHub-style contribution graph for challenge progress
 */

'use client';

import { useMemo } from 'react';
import useSWR from 'swr';
import { parseISO } from 'date-fns';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Typography } from '@/components/ui/typography';
import { Skeleton } from '@/components/ui/skeleton';
import type { DailyChallengeMetrics } from '@/lib/types';
import { fetcher } from '@/lib/fetcher';
import { dateRange, weekdayIndex } from '@/lib/time';

interface HeatmapCalendarProps {
  challengeId: string;
  startDate: string;
  endDate: string;
  currentDay: number;
  /** The user's today (YYYY-MM-DD, their timezone). Days after it are "future". */
  today: string;
}

interface Cell {
  date: Date;
  dateStr: string;
  metric: DailyChallengeMetrics | null;
  isFuture: boolean;
}

const BLANK: Cell = { date: new Date(0), dateStr: '', metric: null, isFuture: true };

export function HeatmapCalendar({ challengeId, startDate, endDate, today }: HeatmapCalendarProps) {
  const { data, isLoading } = useSWR<DailyChallengeMetrics[]>(
    `/api/challenges/${challengeId}/metrics`,
    fetcher
  );

  const metrics = useMemo(() => {
    const map: Record<string, DailyChallengeMetrics> = {};
    (data ?? []).forEach((m) => {
      map[m.date] = m;
    });
    return map;
  }, [data]);

  const getColorClass = (completionPct: number | null | undefined): string => {
    if (completionPct === null || completionPct === undefined) return 'bg-white/[0.05]';
    if (completionPct <= 0) return 'bg-white/[0.09]';
    if (completionPct < 40) return 'bg-accent/25';
    if (completionPct < 70) return 'bg-accent/50';
    if (completionPct < 90) return 'bg-accent/75';
    return 'bg-accent';
  };

  // Calendar maths on YYYY-MM-DD strings: no UTC/local date drift.
  const weeks = useMemo(() => {
    const result: Cell[][] = [];
    let week: Cell[] = [];

    // Pad the first week so columns line up with Sunday-first labels.
    for (let i = 0; i < weekdayIndex(startDate); i++) week.push(BLANK);

    for (const dateStr of dateRange(startDate, endDate)) {
      week.push({
        date: parseISO(dateStr),
        dateStr,
        metric: metrics[dateStr] ?? null,
        isFuture: dateStr > today,
      });
      if (weekdayIndex(dateStr) === 6) {
        result.push(week);
        week = [];
      }
    }
    if (week.length > 0) {
      while (week.length < 7) week.push(BLANK);
      result.push(week);
    }
    return result;
  }, [startDate, endDate, metrics, today]);

  if (isLoading) {
    return <Skeleton className="h-40 w-full" />;
  }

  const dayLabels = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

  return (
    <TooltipProvider>
      <div className="overflow-x-auto">
        <div className="inline-flex flex-col gap-1">
          {/* Day labels */}
          <div className="flex gap-1 mb-1 items-end">
            <div className="w-4" />
            {weeks[0]?.map((_, idx) => (
              <div key={idx} className="w-5 h-4 text-[10px] text-ink-muted text-center">
                {dayLabels[idx]}
              </div>
            ))}
          </div>
          
          {/* Weeks */}
          {weeks.map((week, weekIdx) => (
            <div key={weekIdx} className="flex gap-1 items-center">
              {/* Week number */}
              <div className="w-4 text-[10px] text-ink-muted text-right">
                {weekIdx + 1}
              </div>
              
              {/* Days */}
              {week.map((day, dayIdx) => {
                if (!day.dateStr) {
                  return <div key={dayIdx} className="w-3 h-3" />;
                }
                
                const completion = day.metric?.overall_completion_pct;
                const colorClass = day.isFuture 
                  ? 'bg-transparent shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]' 
                  : getColorClass(completion);
                
                return (
                  <Tooltip key={dayIdx}>
                    <TooltipTrigger asChild>
                      <div 
                        className={`w-5 h-5 rounded-[5px] cursor-pointer transition-transform hover:scale-110 ${colorClass}`}
                      />
                    </TooltipTrigger>
                    <TooltipContent side="top" className="text-xs">
                      <div className="font-medium">
                        Day {day.metric?.day_number || '—'}
                      </div>
                      <div className="text-muted-foreground">
                        {day.date.toLocaleDateString('en-US', { 
                          month: 'short', 
                          day: 'numeric' 
                        })}
                      </div>
                      {!day.isFuture && (
                        <div className={completion && completion >= 70 ? 'text-success' : 'text-warning'}>
                          {Math.min(100, Math.round(completion ?? 0))}% complete
                        </div>
                      )}
                      {day.isFuture && (
                        <div className="text-muted-foreground">Future</div>
                      )}
                    </TooltipContent>
                  </Tooltip>
                );
              })}
            </div>
          ))}
        </div>
        
        {/* Color legend */}
        <div className="flex items-center gap-1.5 mt-3">
          <Typography variant="caption" color="muted">Less</Typography>
          <div className="w-3.5 h-3.5 rounded-[4px] bg-white/[0.09]" />
          <div className="w-3.5 h-3.5 rounded-[4px] bg-accent/25" />
          <div className="w-3.5 h-3.5 rounded-[4px] bg-accent/50" />
          <div className="w-3.5 h-3.5 rounded-[4px] bg-accent/75" />
          <div className="w-3.5 h-3.5 rounded-[4px] bg-accent" />
          <Typography variant="caption" color="muted">More</Typography>
        </div>
      </div>
    </TooltipProvider>
  );
}
