'use client';

import { motion } from 'framer-motion';
import { CalendarClock, Pencil, UserPlus, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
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
  /** Current time, for "studying now" durations. */
  now: number;
  /** A session is running right now (own bar shows a pulse). */
  runningNow: boolean;
  tomorrowTarget: number | null;
  onEditToday: () => void;
  onEditTomorrow: () => void;
  onOpenBuddies: () => void;
}

function Bar({ pct, className, reached }: { pct: number; className?: string; reached?: boolean }) {
  const v = clampPct(pct);
  return (
    <div
      className={cn('w-full overflow-hidden rounded-full bg-white/[0.07]', className)}
      role="progressbar"
      aria-valuenow={v}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <motion.div
        className={cn('h-full rounded-full', reached ? 'bg-success' : 'bg-accent')}
        initial={{ width: 0 }}
        animate={{ width: `${v}%` }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
      />
    </div>
  );
}

function minutesSince(iso: string | null, now: number): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? Math.max(0, Math.floor((now - t) / 60000)) : null;
}

export function StudyOverview({
  studiedMinutes,
  targetMinutes,
  daysToExam,
  buddies,
  buddiesAvailable,
  now,
  runningNow,
  tomorrowTarget,
  onEditToday,
  onEditTomorrow,
  onOpenBuddies,
}: StudyOverviewProps) {
  const hasTarget = !!targetMinutes && targetMinutes > 0;
  const pct = hasTarget ? (studiedMinutes / targetMinutes!) * 100 : 0;
  const reached = hasTarget && studiedMinutes >= targetMinutes!;
  const left = hasTarget ? Math.max(0, targetMinutes! - studiedMinutes) : 0;

  return (
    <section aria-labelledby="overview-h" className="rounded-3xl bg-surface p-5 shadow-[inset_0_0_0_1px_var(--line)]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="overview-h" className="flex items-center gap-2 text-sm font-semibold text-ink-muted">
            Studied today
            {runningNow && (
              <span className="inline-flex items-center gap-1 text-accent">
                <span className="h-2 w-2 animate-pulse rounded-full bg-accent" aria-hidden="true" />
                counting
              </span>
            )}
          </h2>
          <p className="tnum mt-1 flex flex-wrap items-baseline gap-x-2 leading-none">
            <span className="text-[36px] font-extrabold tracking-tight text-ink">{formatMinutes(studiedMinutes)}</span>
            {hasTarget && <span className="text-base font-semibold text-ink-muted">of {formatMinutes(targetMinutes!)}</span>}
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={onEditToday} aria-label="Edit today's target">
          <Pencil aria-hidden="true" />
          {hasTarget ? 'Target' : 'Set target'}
        </Button>
      </div>

      <Bar pct={pct} reached={reached} className="mt-4 h-4" />
      <p className="mt-2 flex flex-wrap items-center justify-between gap-x-3 text-sm text-ink-muted">
        <span>
          {!hasTarget
            ? 'Set a target to see your progress.'
            : reached
              ? 'Target reached. Anything more is a bonus.'
              : `${formatMinutes(left)} to go`}
        </span>
        {daysToExam !== null && daysToExam >= 0 && (
          <span className="inline-flex items-center gap-1">
            <CalendarClock className="h-4 w-4" aria-hidden="true" />
            {daysToExam === 0 ? 'Exam today' : `${daysToExam} day${daysToExam === 1 ? '' : 's'} to exam`}
          </span>
        )}
      </p>

      {buddiesAvailable && (
        <div className="mt-5 border-t border-line pt-4">
          {buddies.length > 0 ? (
            <ul className="space-y-4" aria-label="Your study buddies today">
              {buddies.map((b) => {
                const bHas = b.target_minutes > 0;
                const bPct = bHas ? (b.studied_minutes / b.target_minutes) * 100 : 0;
                const since = b.is_live ? minutesSince(b.live_since, now) : null;
                return (
                  <li key={b.buddy_id}>
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0 truncate text-[15px] font-semibold text-ink">{b.display_name}</span>
                      <span className="tnum shrink-0 text-sm text-ink-muted">
                        <span className="font-semibold text-ink">{formatMinutes(b.studied_minutes)}</span>
                        {bHas && ` / ${formatMinutes(b.target_minutes)}`}
                      </span>
                    </div>
                    <Bar pct={bPct} reached={bHas && b.studied_minutes >= b.target_minutes} className="mt-1.5 h-2" />
                    {b.is_live && (
                      <p className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-success">
                        <span className="relative flex h-2 w-2" aria-hidden="true">
                          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-60" />
                          <span className="relative inline-flex h-2 w-2 rounded-full bg-success" />
                        </span>
                        studying now{b.live_subject ? ` · ${b.live_subject}` : ''}
                        {since !== null ? ` · ${formatMinutes(since)}` : ''}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-ink-muted">Study is easier together. Invite a friend and see their day here.</p>
          )}
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        {buddiesAvailable && (
          <>
            <Button variant={buddies.length === 0 ? 'default' : 'secondary'} size="sm" onClick={onOpenBuddies}>
              <UserPlus aria-hidden="true" />
              Invite a friend
            </Button>
            {buddies.length > 0 && (
              <Button variant="secondary" size="sm" onClick={onOpenBuddies}>
                <Users aria-hidden="true" />
                Buddies
              </Button>
            )}
          </>
        )}
        <Button variant="ghost" size="sm" onClick={onEditTomorrow}>
          {tomorrowTarget && tomorrowTarget > 0 ? `Tomorrow's target: ${formatMinutes(tomorrowTarget)}` : "Set tomorrow's target"}
        </Button>
      </div>
    </section>
  );
}
