'use client';

import Link from 'next/link';
import { Flame, Sparkles } from 'lucide-react';
import { dayPart, type DayPart } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { COACH_ENABLED } from '@/lib/features';

const GREETING: Record<DayPart, string> = {
  morning: 'Good morning',
  afternoon: 'Good afternoon',
  evening: 'Good evening',
  night: 'Still up',
};

interface TodayHeaderProps {
  firstName: string;
  /** IANA timezone, so the greeting matches the user's clock. */
  timeZone: string;
  /** null = no active challenge */
  dayNumber: number | null;
  totalDays: number;
  challengeCompleted: boolean;
  /** Current streak in days (the flame is amber, the only amber on Home). */
  streak: number;
  /** False once the day was already ended (the next study day has started early). */
  canEndDay?: boolean;
  onEndDay: () => void;
}

function hourIn(timeZone: string): number {
  try {
    return Number(
      new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone }).format(new Date())
    ) % 24;
  } catch {
    return new Date().getHours();
  }
}

/** One compact row: greeting + "Day 1/100" on the left; streak flame and a labelled "End day" on the right. */
export function TodayHeader({ firstName, timeZone, dayNumber, totalDays, challengeCompleted, streak, canEndDay = true, onEndDay }: TodayHeaderProps) {
  const greeting = `${GREETING[dayPart(hourIn(timeZone))]}, ${firstName}`;
  return (
    <header className="flex items-center justify-between gap-2">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-ink-muted">{greeting}</p>
        <h1 className="tnum mt-0.5 flex items-baseline gap-1 leading-none">
          {dayNumber !== null ? (
            <>
              <span className="text-[26px] font-extrabold tracking-tight text-ink">Day {dayNumber}</span>
              <span className="text-sm font-semibold text-ink-muted">/{totalDays}</span>
            </>
          ) : (
            <span className="text-[24px] font-extrabold tracking-tight text-ink">
              {challengeCompleted ? 'Sprint complete' : 'Welcome'}
            </span>
          )}
        </h1>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <span
          className="tnum inline-flex items-center gap-1 px-1 text-base font-bold text-ink"
          aria-label={`${streak} day streak`}
          title="Day streak"
        >
          <Flame className={streak > 0 ? 'h-5 w-5 fill-streak text-streak' : 'h-5 w-5 text-ink-muted'} aria-hidden="true" />
          {streak}
        </span>
        {canEndDay && (
          <Button variant="ghost" size="sm" onClick={onEndDay} className="px-3">
            End day
          </Button>
        )}
        {COACH_ENABLED && (
          <Button variant="ghost" size="icon" asChild>
            <Link href="/chat" aria-label="Talk to your coach" title="Talk to your coach">
              <Sparkles aria-hidden="true" />
            </Link>
          </Button>
        )}
      </div>
    </header>
  );
}
