'use client';

/**
 * FocusTimer - the hero of the home screen.
 * Same logic as the old QuickTapLogging (server-synced active timer, localStorage
 * fallback, gap warning, optimistic save through logActivity); new presentation.
 */

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { format } from 'date-fns';
import { Play, Square, AlertTriangle, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { Category, ActivityReadWithCategory } from '@/lib/types';
import { apiFetch } from '@/lib/fetcher';
import { formatClock } from '@/lib/format';
import { cn } from '@/lib/utils';

interface FocusTimerProps {
  categories: Category[];
  onActivityLogged: (activity?: ActivityReadWithCategory) => void;
  /** The day the session is logged to (the user's effective day). */
  selectedDate: Date;
  lastEndTime?: string; // HH:MM(:SS)
  onAddPastSession: () => void;
  /** Open the manual-entry sheet pre-pointed at the gap. */
  onLogGap: () => void;
  /** Order of the user's study subjects (the chips follow it). */
  subjects?: string[];
  /** Category of the most recent session, used to preselect a subject. */
  lastCategoryName?: string | null;
  /** Tells the page when a session starts/stops (drives the live bar and tab-wide status). */
  onRunningChange?: (running: { name: string; startTime: string } | null) => void;
}

interface RunningActivity {
  categoryId: string;
  categoryName: string;
  startTime: string; // ISO
}

interface Chip {
  id: string;
  name: string;
  color: string;
}

const FALLBACK_COLOR = '#808080';

const STORAGE_KEY = 'progressly_running_activity';
export const TIMER_CHANGED_EVENT = 'progressly:timer-changed';
const LAST_SUBJECT_KEY = 'progressly_last_subject';
const GAP_THRESHOLD_MINUTES = 5;
const VISIBLE_CHIPS = 6;

export function FocusTimer({
  categories,
  onActivityLogged,
  selectedDate,
  lastEndTime,
  onAddPastSession,
  onLogGap,
  subjects = [],
  lastCategoryName = null,
  onRunningChange,
}: FocusTimerProps) {
  const [running, setRunning] = useState<RunningActivity | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedChipId, setSelectedChipId] = useState<string | null>(null);
  const [showAllChips, setShowAllChips] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [gap, setGap] = useState<{ from: string; to: string; minutes: number } | null>(null);

  // Chips: the user's study subjects (the server only sends study categories), in their own order.
  const chips = useMemo((): Chip[] => {
    const order = new Map(subjects.map((n, i) => [n.toLowerCase(), i]));
    return [...categories]
      .sort((a, b) => (order.get(a.name.toLowerCase()) ?? 999) - (order.get(b.name.toLowerCase()) ?? 999))
      .map((c) => ({ id: String(c.id), name: c.name, color: c.color || FALLBACK_COLOR }));
  }, [categories, subjects]);

  // Preselect the last used subject: what the user picked last time, else their latest session.
  const [lastUsed, setLastUsed] = useState<string | null>(null);
  useEffect(() => {
    try {
      setLastUsed(localStorage.getItem(LAST_SUBJECT_KEY));
    } catch {
      /* private mode */
    }
  }, []);
  const preferred = useMemo(() => {
    const want = [lastUsed, lastCategoryName].filter(Boolean).map((n) => n!.toLowerCase());
    for (const w of want) {
      const hit = chips.find((c) => c.name.toLowerCase() === w);
      if (hit) return hit;
    }
    return null;
  }, [chips, lastUsed, lastCategoryName]);

  const selected = chips.find((c) => c.id === selectedChipId) ?? preferred ?? chips[0] ?? null;
  const visibleChips = showAllChips ? chips : chips.slice(0, VISIBLE_CHIPS);

  const readLocalTimer = (): RunningActivity | null => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (!stored) return null;
      const parsed = JSON.parse(stored) as RunningActivity;
      return parsed.categoryId && parsed.categoryName && parsed.startTime ? parsed : null;
    } catch {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }
  };

  /**
   * Tells the server a timer started. If another device is already studying, the server answers with
   * ITS timer and we adopt it instead of running a second one.
   */
  const syncStart = async (timer: RunningActivity) => {
    try {
      const res = await apiFetch<{
        active_timer: { category_id: string; category_name: string; start_time: string };
        conflict: boolean;
      }>('/api/timer/active', {
        method: 'POST',
        body: JSON.stringify({
          category_id: String(timer.categoryId),
          category_name: timer.categoryName,
          start_time: timer.startTime,
        }),
      });
      if (res.conflict) {
        setRunning({
          categoryId: res.active_timer.category_id,
          categoryName: res.active_timer.category_name,
          startTime: res.active_timer.start_time,
        });
        setError(`You are already studying ${res.active_timer.category_name} on another device.`);
      }
    } catch (e) {
      console.error('Failed to sync timer:', e);
    }
  };

  const fetchActiveTimer = useCallback(async () => {
    try {
      const data = await apiFetch<{
        active_timer: { category_id: string; category_name: string; start_time: string } | null;
      }>('/api/timer/active');
      if (data.active_timer) {
        const timer: RunningActivity = {
          categoryId: data.active_timer.category_id,
          categoryName: data.active_timer.category_name,
          startTime: data.active_timer.start_time,
        };
        setRunning(timer);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(timer));
      } else {
        // The server is the source of truth: no timer there means it was stopped (maybe on another device).
        setRunning(null);
      }
    } catch (e) {
      console.error('Failed to fetch active timer:', e);
      const local = readLocalTimer();
      if (local) setRunning(local);
    } finally {
      setIsLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    fetchActiveTimer();
  }, [fetchActiveTimer]);

  // Another device may have started or stopped the timer while this tab was in the background.
  useEffect(() => {
    const onVisible = () => {
      if (!document.hidden) void fetchActiveTimer();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [fetchActiveTimer]);

  // Quick Setup can start a timer from outside this component.
  useEffect(() => {
    const onExternalStart = () => void fetchActiveTimer();
    window.addEventListener(TIMER_CHANGED_EVENT, onExternalStart);
    return () => window.removeEventListener(TIMER_CHANGED_EVENT, onExternalStart);
  }, [fetchActiveTimer]);

  useEffect(() => {
    if (running) localStorage.setItem(STORAGE_KEY, JSON.stringify(running));
    else localStorage.removeItem(STORAGE_KEY);
    onRunningChange?.(running ? { name: running.categoryName, startTime: running.startTime } : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);

  useEffect(() => {
    if (running) {
      const tick = () => setElapsed(Math.floor((Date.now() - new Date(running.startTime).getTime()) / 1000));
      tick();
      timerRef.current = setInterval(tick, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
      setElapsed(0);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [running]);

    const startTimer = useCallback(async (chip: Chip) => {
    setError(null);
    const categoryId = chip.id;
    const timer: RunningActivity = { categoryId, categoryName: chip.name, startTime: new Date().toISOString() };
    try {
      localStorage.setItem(LAST_SUBJECT_KEY, chip.name);
      setLastUsed(chip.name);
    } catch {
      /* private mode */
    }
    setRunning(timer);
    void syncStart(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const checkForGap = useCallback((): boolean => {
    if (!lastEndTime || running) return false;
    try {
      const now = new Date();
      const [h, m, s] = lastEndTime.split(':').map(Number);
      const lastEnd = new Date(format(selectedDate, 'yyyy-MM-dd') + 'T00:00:00');
      lastEnd.setHours(h, m, s || 0);
      const minutes = Math.floor((now.getTime() - lastEnd.getTime()) / 60000);
      if (minutes > GAP_THRESHOLD_MINUTES) {
        const fmt = (d: Date) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
        setGap({ from: fmt(lastEnd), to: fmt(now), minutes });
        return true;
      }
    } catch (e) {
      console.error('Error checking gap:', e);
    }
    return false;
  }, [lastEndTime, running, selectedDate]);

  // "Plan my day" asks for a block to start: select that subject and start (no gap prompt, the plan chose the time).
  useEffect(() => {
    const onStartSubject = (e: Event) => {
      const subject = String((e as CustomEvent<{ subject?: string }>).detail?.subject ?? '').toLowerCase();
      const chip = chips.find((c) => c.name.toLowerCase() === subject);
      if (!chip || running) return;
      setSelectedChipId(chip.id);
      void startTimer(chip);
    };
    window.addEventListener('progressly:start-subject', onStartSubject);
    return () => window.removeEventListener('progressly:start-subject', onStartSubject);
  }, [chips, running, startTimer]);

  const handleStart = () => {
    if (!selected) return;
    if (!checkForGap()) startTimer(selected);
  };

  const handleStop = useCallback(async () => {
    if (!running || isSaving) return;
    setIsSaving(true);
    setError(null);
    try {
      // The server saves the session (and decides the study day), so a second device or a stale tab cannot double-save.
      const res = await apiFetch<{
        logged: ActivityReadWithCategory | null;
        minutes: number;
        discarded: 'no_timer' | 'too_short' | 'too_long' | 'bad_start' | 'unknown_subject' | null;
      }>('/api/timer/stop', { method: 'POST' });
      setRunning(null);
      if (res.logged) onActivityLogged(res.logged);
      else if (res.discarded === 'too_long') {
        setError('That timer ran for over 16 hours, so it was not saved. Use "Add past session" for the real time.');
      } else if (res.discarded === 'unknown_subject') {
        setError('That subject no longer exists, so the session was not saved.');
      } else if (res.discarded === 'no_timer') {
        onActivityLogged(); // it was already stopped on another device: just refresh
      }
      // under 1 minute: nothing to save, nothing to say
    } catch (e) {
      console.error('Failed to save activity:', e);
      setError("Couldn't save that session. Your timer is still running, so try Stop again.");
    } finally {
      setIsSaving(false);
    }
  }, [running, isSaving, onActivityLogged]);

  if (isLoading) {
    // Same footprint as the idle state: nothing jumps when the timer state arrives.
    return (
      <section id="focus-timer" aria-busy="true" className="rounded-3xl bg-surface p-5">
        <Skeleton className="h-4 w-24" />
        <div className="mt-4 flex flex-wrap gap-2">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-11 w-24 rounded-full" />
          ))}
        </div>
        <Skeleton className="mt-5 h-16 w-full rounded-2xl" />
      </section>
    );
  }

  return (
    <section
      id="focus-timer"
      aria-label="Focus timer"
      className="rounded-3xl bg-surface p-4 shadow-[inset_0_0_0_1px_var(--line)]"
    >
      {running ? (
        <div className="flex flex-col items-center py-2 text-center">
          <div className="flex items-center gap-2 text-sm font-semibold text-ink-muted">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-accent" aria-hidden="true" />
            {running.categoryName}
          </div>
          <div
            className={cn(
              'tnum mt-3 font-extrabold leading-none tracking-tight text-ink',
              elapsed >= 3600 ? 'text-[40px] sm:text-[56px]' : 'text-[52px] sm:text-[64px]'
            )}
            role="timer"
            aria-label={`Elapsed ${formatClock(elapsed)}`}
          >
            {formatClock(elapsed)}
          </div>
          <p className="mt-2 text-sm text-ink-muted">
            Started{' '}
            {new Date(running.startTime).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
          </p>
          <Button
            size="lg"
            variant="secondary"
            className="mt-6 w-full bg-warning/15 text-warning hover:bg-warning/25"
            onClick={handleStop}
            disabled={isSaving}
          >
            <Square className="!size-5 fill-current" aria-hidden="true" />
            {isSaving ? 'Saving…' : 'Stop'}
          </Button>
        </div>
      ) : (
        <>
          <h2 className="text-sm font-semibold text-ink-muted">What are you studying?</h2>
          {chips.length === 0 && (
            <p className="mt-3 text-sm text-ink-muted">Add a subject in Settings to start the timer.</p>
          )}
          <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label="Subject">
            {visibleChips.map((chip) => {
              const active = selected?.id === chip.id;
              return (
                <button
                  key={chip.id}
                  role="radio"
                  aria-checked={active}
                  onClick={() => setSelectedChipId(chip.id)}
                  className={cn(
                    'inline-flex min-h-[44px] items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors',
                    active
                      ? 'bg-raised text-ink ring-2 ring-accent'
                      : 'bg-raised/60 text-ink-muted hover:bg-raised hover:text-ink'
                  )}
                >
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: chip.color }} aria-hidden="true" />
                  {chip.name}
                </button>
              );
            })}
            {chips.length > VISIBLE_CHIPS && (
              <button
                onClick={() => setShowAllChips((v) => !v)}
                className="inline-flex min-h-[44px] items-center gap-1 rounded-full px-3 text-sm font-semibold text-ink-muted hover:text-ink"
              >
                {showAllChips ? 'Show less' : `+${chips.length - VISIBLE_CHIPS} more`}
              </button>
            )}
          </div>

          <Button size="lg" className="mt-4 h-16 w-full rounded-2xl text-lg" onClick={handleStart} disabled={!selected}>
            <Play className="!size-5 fill-current" aria-hidden="true" />
            {selected ? `Start ${selected.name}` : 'Start studying'}
          </Button>
        </>
      )}

      {error && (
        <p role="alert" className="mt-3 text-center text-sm text-warning">
          {error}
        </p>
      )}

      <div className="mt-1 flex justify-center">
        <button
          onClick={onAddPastSession}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-ink-muted transition-colors hover:text-ink"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add past session
        </button>
      </div>

      <Dialog open={!!gap} onOpenChange={(o) => !o && setGap(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-warning">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              Untracked time
            </DialogTitle>
            <DialogDescription className="pt-1 text-ink-muted">
              {gap && (
                <>
                  Your last session ended at <span className="font-semibold text-ink">{gap.from}</span>. That leaves{' '}
                  {Math.floor(gap.minutes / 60)}h {gap.minutes % 60}m before now ({gap.to}) with nothing logged.
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-col gap-2 sm:flex-row">
            <Button
              variant="outline"
              onClick={() => {
                setGap(null);
                if (selected) startTimer(selected);
              }}
            >
              Start anyway
            </Button>
            <Button
              onClick={() => {
                setGap(null);
                onLogGap();
              }}
            >
              Log the gap
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
