'use client';

import { CalendarClock, Pencil, Plus } from 'lucide-react';
import { ProgressRing } from '@/components/ui/progress-ring';
import { clampPct, formatMinutes } from '@/lib/format';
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
}

const MAX_AVATARS = 4;

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

/** Small avatar circle; a tiny green dot marks a buddy who is studying right now. */
function Avatar({ buddy }: { buddy: BuddySummary }) {
  return (
    <li className="relative">
      <span
        className="flex h-8 w-8 items-center justify-center rounded-full bg-raised text-[11px] font-bold text-ink shadow-[0_0_0_2px_rgb(var(--surface))]"
        title={buddy.display_name}
        aria-label={`${buddy.display_name}${buddy.is_live ? ', studying now' : ''}`}
      >
        {initials(buddy.display_name)}
      </span>
      {buddy.is_live && (
        <span
          className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-accent shadow-[0_0_0_2px_rgb(var(--surface))]"
          aria-hidden="true"
        />
      )}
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
}: StudyOverviewProps) {
  const hasTarget = !!targetMinutes && targetMinutes > 0;
  const pct = hasTarget ? (studiedMinutes / targetMinutes!) * 100 : 0;
  const reached = hasTarget && studiedMinutes >= targetMinutes!;
  const left = hasTarget ? Math.max(0, targetMinutes! - studiedMinutes) : 0;
  const shown = buddies.slice(0, MAX_AVATARS);
  const extra = buddies.length - shown.length;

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
        <div className="mt-3 flex items-center gap-3 border-t border-line pt-3">
          {buddies.length > 0 ? (
            <button
              type="button"
              onClick={onOpenBuddies}
              className="flex min-h-[44px] items-center rounded-full pr-1"
              aria-label={`Study buddies (${buddies.length}). Open`}
            >
              <ul className="flex -space-x-2" aria-hidden="false">
                {shown.map((b) => (
                  <Avatar key={b.buddy_id} buddy={b} />
                ))}
              </ul>
              {extra > 0 && <span className="ml-2 text-xs font-semibold text-ink-muted">+{extra}</span>}
            </button>
          ) : (
            <p className="min-w-0 flex-1 text-sm text-ink-muted">Study is easier together.</p>
          )}
          <button
            type="button"
            onClick={onOpenBuddies}
            className={cn(
              'ml-auto inline-flex min-h-[44px] items-center gap-1 rounded-full px-3.5 text-sm font-semibold text-info',
              'shadow-[inset_0_0_0_1.5px_rgb(var(--info)/0.45)] transition-colors hover:bg-info/10'
            )}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Invite
          </button>
        </div>
      )}
    </section>
  );
}
