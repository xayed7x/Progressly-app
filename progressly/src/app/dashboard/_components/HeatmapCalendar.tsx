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
    if (completionPct === null || completionPct === undefined) return 'bg-muted';
    if (completionPct === 0) return 'bg-gray-300 dark:bg-gray-700';
    if (completionPct < 25) return 'bg-orange-200 dark:bg-orange-900';
    if (completionPct < 50) return 'bg-yellow-200 dark:bg-yellow-800';
    if (completionPct < 75) return 'bg-green-200 dark:bg-green-800';
    if (completionPct < 90) return 'bg-green-400 dark:bg-green-600';
    return 'bg-green-600 dark:bg-green-500';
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
    return <div className="animate-pulse h-24 bg-muted rounded" />;
  }

  const dayLabels = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

  return (
    <TooltipProvider>
      <div className="overflow-x-auto">
        <div className="inline-flex flex-col gap-1">
          {/* Day labels */}
          <div className="flex gap-1 mb-1">
            <div className="w-3" /> {/* Spacer for alignment */}
            {weeks[0]?.map((_, idx) => (
              <div key={idx} className="w-3 h-3 text-[8px] text-muted-foreground text-center">
                {dayLabels[idx]}
              </div>
            ))}
          </div>
          
          {/* Weeks */}
          {weeks.map((week, weekIdx) => (
            <div key={weekIdx} className="flex gap-1 items-center">
              {/* Week number */}
              <div className="w-3 text-[8px] text-muted-foreground text-right">
                {weekIdx + 1}
              </div>
              
              {/* Days */}
              {week.map((day, dayIdx) => {
                if (!day.dateStr) {
                  return <div key={dayIdx} className="w-3 h-3" />;
                }
                
                const completion = day.metric?.overall_completion_pct;
                const colorClass = day.isFuture 
                  ? 'bg-muted border border-dashed border-muted-foreground/20' 
                  : getColorClass(completion);
                
                return (
                  <Tooltip key={dayIdx}>
                    <TooltipTrigger asChild>
                      <div 
                        className={`w-3 h-3 rounded-sm cursor-pointer transition-transform hover:scale-125 ${colorClass}`}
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
                        <div className={completion && completion >= 70 ? 'text-green-500' : 'text-orange-500'}>
                          {completion ?? 0}% complete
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
        <div className="flex items-center gap-1 mt-3">
          <Typography variant="caption" color="muted">Less</Typography>
          <div className="w-3 h-3 rounded-sm bg-gray-300 dark:bg-gray-700" />
          <div className="w-3 h-3 rounded-sm bg-orange-200 dark:bg-orange-900" />
          <div className="w-3 h-3 rounded-sm bg-yellow-200 dark:bg-yellow-800" />
          <div className="w-3 h-3 rounded-sm bg-green-200 dark:bg-green-800" />
          <div className="w-3 h-3 rounded-sm bg-green-400 dark:bg-green-600" />
          <div className="w-3 h-3 rounded-sm bg-green-600 dark:bg-green-500" />
          <Typography variant="caption" color="muted">More</Typography>
        </div>
      </div>
    </TooltipProvider>
  );
}
