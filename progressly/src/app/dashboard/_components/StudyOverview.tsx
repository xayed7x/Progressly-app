'use client';

import { CalendarClock, Pencil, Plus, UserPlus } from 'lucide-react';
import { ProgressRing } from '@/components/ui/progress-ring';
import { clampPct, formatMinutes } from '@/lib/format';
import { firstWord, liveElapsedMinutes, sortBuddies } from '@/lib/buddies';
import type { BuddySummary } from '@/lib/types';
import { cn } from '@/lib/utils';

interface StudyOverviewProps {
  studiedMinutes: number;
  /** null = no target yet */
  targetMinutes: number | null;
  /** Days until the exam, or null. */
  daysToExam: number | null;
  buddies: BuddySummary[];
  /** false = buddy features not available yet (hide the buddy UI). */
  buddiesAvailable: boolean;
  /** A session is running right now (shows "counting"). */
  runningNow: boolean;
  /** Opens the Target sheet (Today / Tomorrow tabs). */
  onEditTarget: () => void;
  onOpenBuddies: () => void;
  /** Current time in ms; the parent ticks it so live minutes advance. */
  now: number;
}

const MAX_ROWS = 4;

function initial(name: string): string {
  return (Array.from(name.trim())[0] ?? '?').toUpperCase();
}

/** One buddy: avatar, first name, time / target, thin bar, and a live line when studying. */
function BuddyRow({ buddy, now }: { buddy: BuddySummary; now: number }) {
  const live = buddy.is_live ? liveElapsedMinutes(buddy.live_since, now) : 0;
  const minutes = buddy.studied_minutes + live;
  const target = buddy.target_minutes;
  const pct = target > 0 ? clampPct((minutes / target) * 100) : 0;
  const name = firstWord(buddy.display_name) || 'Buddy';
  return (
    <li className="flex items-center gap-2.5 py-1.5">
      <span
        className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-raised text-[12px] font-bold text-ink"
        aria-hidden="true"
      >
        {initial(name)}
        {buddy.is_live && (
          <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-accent shadow-[0_0_0_2px_rgb(var(--surface))]" />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="min-w-0 truncate text-sm font-semibold text-ink">{name}</span>
          <span className="tnum shrink-0 text-xs font-semibold text-ink-muted">
            {formatMinutes(minutes)}
            {target > 0 && <span className="font-normal"> / {formatMinutes(target)}</span>}
          </span>
        </div>
        <div
          className="mt-1 h-1 overflow-hidden rounded-full bg-raised"
          role="progressbar"
          aria-label={`${name}'s progress today`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(pct)}
        >
          <div className={cn('h-full rounded-full', target > 0 && minutes >= target ? 'bg-success' : 'bg-accent')} style={{ width: `${pct}%` }} />
        </div>
        {buddy.is_live && (
          <p className="mt-0.5 truncate text-[11px] font-medium text-accent-text">
            <span aria-hidden="true">● </span>
            Studying{buddy.live_subject ? ` ${buddy.live_subject}` : ''} · {formatMinutes(live)}
          </p>
        )}
      </div>
    </li>
  );
}

/** "Studied today": big time + remaining on the left, a progress ring on the right, buddies underneath. */
export function StudyOverview({
  studiedMinutes,
  targetMinutes,
  daysToExam,
  buddies,
  buddiesAvailable,
  runningNow,
  onEditTarget,
  onOpenBuddies,
  now,
}: StudyOverviewProps) {
  const hasTarget = !!targetMinutes && targetMinutes > 0;
  const pct = hasTarget ? (studiedMinutes / targetMinutes!) * 100 : 0;
  const reached = hasTarget && studiedMinutes >= targetMinutes!;
  const left = hasTarget ? Math.max(0, targetMinutes! - studiedMinutes) : 0;
  const sorted = sortBuddies(buddies, now);
  const shown = sorted.slice(0, MAX_ROWS);
  const extra = sorted.length - shown.length;

  return (
    <section aria-labelledby="overview-h" className="rounded-3xl bg-surface p-4 shadow-[inset_0_0_0_1px_var(--line)]">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <button
            type="button"
            onClick={onEditTarget}
            aria-label={hasTarget ? "Edit your study target" : 'Set your study target'}
            className="-my-1 -ml-2 inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-ink-muted transition-colors hover:text-ink"
          >
            <span id="overview-h">Studied today</span>
            {runningNow && (
              <span className="inline-flex items-center gap-1 text-accent-text">
                <span className="h-2 w-2 animate-pulse rounded-full bg-accent" aria-hidden="true" />
                counting
              </span>
            )}
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <p className="tnum -mt-1 flex flex-wrap items-baseline gap-x-1.5 leading-none">
            <span className="text-[34px] font-extrabold tracking-tight text-ink">{formatMinutes(studiedMinutes)}</span>
            {hasTarget && (
              <span className="text-lg font-semibold text-ink-muted">
                <span aria-hidden="true">/ </span>
                <span className="sr-only">of </span>
                {formatMinutes(targetMinutes!)}
              </span>
            )}
          </p>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-xs text-ink-muted">
            <span>
              {!hasTarget ? 'Set a target to see progress' : reached ? 'Target reached. The rest is a bonus.' : `${formatMinutes(left)} to go`}
            </span>
            {daysToExam !== null && daysToExam >= 0 && (
              <span className="inline-flex items-center gap-1">
                <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                {daysToExam === 0 ? 'Exam today' : `${daysToExam}d to exam`}
              </span>
            )}
          </p>
        </div>

        <ProgressRing value={pct} size={76} stroke={8} label="Today's progress" arcClassName={reached ? 'stroke-success' : 'stroke-accent'}>
          <span className="tnum text-base font-extrabold text-ink">{Math.round(clampPct(pct))}%</span>
        </ProgressRing>
      </div>

      {buddiesAvailable && (
        <div className="mt-3 border-t border-line pt-2">
          {buddies.length > 0 ? (
            <>
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Buddies</h3>
                <button
                  type="button"
                  onClick={onOpenBuddies}
                  aria-label="Invite a buddy"
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full text-info transition-colors hover:bg-info/10"
                >
                  <UserPlus className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
              <ul className="-mt-1.5">
                {shown.map((b) => (
                  <BuddyRow key={b.buddy_id} buddy={b} now={now} />
                ))}
              </ul>
              {extra > 0 && (
                <button
                  type="button"
                  onClick={onOpenBuddies}
                  className="mt-1 inline-flex min-h-[44px] items-center text-sm font-semibold text-info"
                >
                  +{extra} more
                </button>
              )}
            </>
          ) : (
            <div className="flex items-center gap-3">
              <p className="min-w-0 flex-1 text-sm text-ink-muted">Study is easier together.</p>
              <button
                type="button"
                onClick={onOpenBuddies}
                className={cn(
                  'inline-flex min-h-[44px] items-center gap-1 rounded-full px-3.5 text-sm font-semibold text-info',
                  'shadow-[inset_0_0_0_1.5px_rgb(var(--info)/0.45)] transition-colors hover:bg-info/10'
                )}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Invite
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
