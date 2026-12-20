'use client';

import Link from 'next/link';
import { Moon, Sparkles } from 'lucide-react';
import { ProgressRing } from '@/components/ui/progress-ring';
import { formatMinutes, dayPart, type DayPart } from '@/lib/format';
import { Button } from '@/components/ui/button';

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
  studiedMinutes: number;
  /** null when there is no study target to measure against */
  targetMinutes: number | null;
  onEndDay: () => void;
  onStartChallenge: () => void;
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

export function TodayHeader({
  firstName,
  timeZone,
  dayNumber,
  totalDays,
  challengeCompleted,
  studiedMinutes,
  targetMinutes,
  onEndDay,
  onStartChallenge,
}: TodayHeaderProps) {
  const greeting = `${GREETING[dayPart(hourIn(timeZone))]}, ${firstName}`;
  const pct = targetMinutes ? (studiedMinutes / targetMinutes) * 100 : 0;
  const reached = !!targetMinutes && studiedMinutes >= targetMinutes;

  return (
    <header className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-ink-muted">{greeting}</p>
          {dayNumber !== null ? (
            <h1 className="mt-1 flex items-baseline gap-2">
              <span className="tnum text-[44px] font-extrabold leading-none tracking-tight text-ink">
                Day {dayNumber}
              </span>
              <span className="text-base font-semibold text-ink-muted">of {totalDays}</span>
            </h1>
          ) : (
            <div className="mt-1">
              <h1 className="text-2xl font-extrabold leading-tight tracking-tight text-ink">
                {challengeCompleted ? 'Sprint complete' : 'No challenge yet'}
              </h1>
              <button
                onClick={onStartChallenge}
                className="mt-1 inline-flex min-h-[44px] items-center text-sm font-semibold text-accent underline-offset-4 hover:underline"
              >
                {challengeCompleted ? 'Start a new sprint' : 'Start a 100-day sprint'}
              </button>
            </div>
          )}
        </div>

        <ProgressRing value={pct} size={96} stroke={9} label="Studied today versus target" arcClassName={reached ? 'stroke-success' : 'stroke-accent'}>
          <div>
            <div className="tnum text-lg font-extrabold leading-none text-ink">{formatMinutes(studiedMinutes)}</div>
            <div className="mt-1 text-[11px] leading-none text-ink-muted">
              {targetMinutes ? `of ${formatMinutes(targetMinutes)}` : 'studied'}
            </div>
          </div>
        </ProgressRing>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" onClick={onEndDay}>
          <Moon aria-hidden="true" />
          End my day
        </Button>
        <Button variant="secondary" size="sm" asChild>
          <Link href="/chat">
            <Sparkles aria-hidden="true" />
            Talk to coach
          </Link>
        </Button>
      </div>
    </header>
  );
}
