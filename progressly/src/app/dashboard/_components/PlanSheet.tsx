'use client';

import { useEffect, useState } from 'react';
import { Play, Sparkles } from 'lucide-react';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { apiFetch } from '@/lib/fetcher';
import { formatMinutes } from '@/lib/format';
import type { DayPlan } from '@/lib/plan';

/** FocusTimer listens for this and starts the timer on the subject. */
export const START_SUBJECT_EVENT = 'progressly:start-subject';

type PlanResponse = DayPlan & { used_today: number | null; limit: number };

function clock(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

interface PlanSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Disables the Start buttons while a session is already running. */
  running: boolean;
}

/** "Plan my day": one request when opened, a Start button per block. */
export function PlanSheet({ open, onOpenChange, running }: PlanSheetProps) {
  const [plan, setPlan] = useState<PlanResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setPlan(null);
    apiFetch<PlanResponse>('/api/plan', { method: 'POST', body: '{}' })
      .then((p) => !cancelled && setPlan(p))
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : 'Could not make a plan.'))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [open]);

  const start = (subject: string) => {
    window.dispatchEvent(new CustomEvent(START_SUBJECT_EVENT, { detail: { subject } }));
    onOpenChange(false);
  };

  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title="Plan my day" description="Today's remaining study time, in blocks.">
      <div className="space-y-3 px-5 pb-5">
        {loading && (
          <p className="flex items-center gap-2 py-6 text-sm text-ink-muted" role="status">
            <Sparkles className="h-4 w-4 animate-pulse text-accent-text" aria-hidden="true" />
            Making your plan…
          </p>
        )}
        {error && (
          <p role="alert" className="rounded-2xl bg-warning/10 p-3 text-sm text-warning">
            {error}
          </p>
        )}
        {plan && plan.blocks.length === 0 && (
          <p className="py-6 text-sm text-ink-muted">
            {plan.remaining_minutes < 15 ? 'Today\'s target is done. Anything more is a bonus.' : 'Not enough time left today for a full block. Even a short session counts.'}
          </p>
        )}
        {plan && plan.blocks.length > 0 && (
          <>
            <p className="text-sm text-ink-muted">
              {formatMinutes(plan.remaining_minutes)} to go today
              {plan.source === 'ai' ? '' : ' · simple split'}
            </p>
            <ol className="space-y-2">
              {plan.blocks.map((b) => (
                <li key={`${b.start}-${b.subject}`} className="flex items-center gap-3 rounded-2xl bg-raised/60 p-3 shadow-[inset_0_0_0_1px_var(--line)]">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-bold text-ink">{b.subject}</p>
                    <p className="tnum text-sm text-ink-muted">
                      {clock(b.start)} · {formatMinutes(b.minutes)}
                    </p>
                  </div>
                  <Button size="sm" variant="secondary" disabled={running} onClick={() => start(b.subject)} aria-label={`Start ${b.subject}`}>
                    <Play aria-hidden="true" />
                    Start
                  </Button>
                </li>
              ))}
            </ol>
            {running && <p className="text-xs text-ink-muted">Stop your running session to start a block.</p>}
          </>
        )}
      </div>
    </BottomSheet>
  );
}
