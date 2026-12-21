'use client';

/**
 * FocusTimer - the hero of the home screen.
 * Same logic as the old QuickTapLogging (server-synced active timer, localStorage
 * fallback, gap warning, optimistic save through logActivity); new presentation.
 */

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { format } from 'date-fns';
import { motion } from 'framer-motion';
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
import { logActivity } from '@/app/dashboard/activity-actions';
import { createCategory } from '@/app/dashboard/category-actions';
import { defaultActivityCategories, defaultCategoryHexColors } from '@/lib/constants';
import { apiFetch } from '@/lib/fetcher';
import { formatClock } from '@/lib/format';
import { cn } from '@/lib/utils';

interface FocusTimerProps {
  categories: Category[];
  onActivityLogged: (activity?: ActivityReadWithCategory) => void;
  addOptimisticActivity?: (activity: any) => void;
  /** The day the session is logged to (the user's effective day). */
  selectedDate: Date;
  lastEndTime?: string; // HH:MM(:SS)
  onAddPastSession: () => void;
  /** Open the manual-entry sheet pre-pointed at the gap. */
  onLogGap: () => void;
  /** The user's study subjects. Empty = not set up yet (legacy chip list). */
  subjects?: string[];
  /** Also offer non-study categories (Settings -> "Show other activities"). */
  showNonStudy?: boolean;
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
  isUserCategory: boolean;
}

const STORAGE_KEY = 'progressly_running_activity';
export const TIMER_CHANGED_EVENT = 'progressly:timer-changed';
const LAST_SUBJECT_KEY = 'progressly_last_subject';
const GAP_THRESHOLD_MINUTES = 5;
const VISIBLE_CHIPS = 6;

export function FocusTimer({
  categories,
  onActivityLogged,
  addOptimisticActivity,
  selectedDate,
  lastEndTime,
  onAddPastSession,
  onLogGap,
  subjects = [],
  showNonStudy = false,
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

  // Chips: the user's study subjects first. Life categories (Sleep, Leisure...) stay hidden
  // unless the user turned them on in Settings. Without a setup we fall back to the old list.
  const chips = useMemo((): Chip[] => {
    const out: Chip[] = [];
    const seen = new Set<string>();
    const push = (name: string) => {
      const key = name.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      const user = categories.find((c) => c.name.toLowerCase() === key);
      out.push({
        id: user ? String(user.id) : `preset-${name}`,
        name: user?.name ?? name,
        color: defaultCategoryHexColors[user?.name ?? name] || user?.color || '#808080',
        isUserCategory: !!user,
      });
    };
    if (subjects.length > 0) {
      subjects.forEach(push);
      if (showNonStudy) {
        categories.forEach((c) => push(c.name));
        defaultActivityCategories.slice(0, 8).forEach(push);
      }
    } else {
      ['Study', 'Skill Development', 'Work'].forEach(push);
      categories.forEach((c) => push(c.name));
      defaultActivityCategories.slice(0, 8).forEach(push);
    }
    return out;
  }, [categories, subjects, showNonStudy]);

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

  const syncTimerToBackend = async (timer: RunningActivity | null) => {
    try {
      if (timer) {
        await apiFetch('/api/timer/active', {
          method: 'POST',
          body: JSON.stringify({
            category_id: String(timer.categoryId),
            category_name: timer.categoryName,
            start_time: timer.startTime,
          }),
        });
      } else {
        await apiFetch('/api/timer/active', { method: 'DELETE' });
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
        const local = readLocalTimer();
        if (local) {
          setRunning(local);
          syncTimerToBackend(local);
        }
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

  const formatTimeForApi = (date: Date): string => date.toTimeString().slice(0, 8);

  const startTimer = useCallback(async (chip: Chip) => {
    setError(null);
    let categoryId = chip.id;
    if (!chip.isUserCategory) {
      try {
        const formData = new FormData();
        formData.set('name', chip.name);
        formData.set('color', defaultCategoryHexColors[chip.name] || '#808080');
        const result = await createCategory(formData);
        if (result.success) categoryId = String(result.data.id);
        else {
          setError("Couldn't start the timer. Check your connection and try again.");
          return;
        }
      } catch (e) {
        console.error('Error creating category:', e);
        setError("Couldn't start the timer. Check your connection and try again.");
        return;
      }
    }
    const timer: RunningActivity = { categoryId, categoryName: chip.name, startTime: new Date().toISOString() };
    try {
      localStorage.setItem(LAST_SUBJECT_KEY, chip.name);
      setLastUsed(chip.name);
    } catch {
      /* private mode */
    }
    setRunning(timer);
    syncTimerToBackend(timer);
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

  const handleStart = () => {
    if (!selected) return;
    if (!checkForGap()) startTimer(selected);
  };

  const handleStop = useCallback(async () => {
    if (!running || isSaving) return;
    setIsSaving(true);
    setError(null);
    try {
      const startDate = new Date(running.startTime);
      const endDate = new Date();
      const startTimeStr = formatTimeForApi(startDate);
      const endTimeStr = formatTimeForApi(endDate);
      const minutes = Math.round((endDate.getTime() - startDate.getTime()) / 60000);

      if (minutes < 1) {
        setRunning(null);
        syncTimerToBackend(null);
        return;
      }

      const activityDate = format(selectedDate, 'yyyy-MM-dd');
      const formData = new FormData();
      formData.set('activity_name', running.categoryName);
      formData.set('category_id', String(running.categoryId));
      formData.set('start_time', startTimeStr);
      formData.set('end_time', endTimeStr);

      addOptimisticActivity?.({
        id: `temp-${Date.now()}`,
        activity_name: running.categoryName,
        start_time: startTimeStr,
        end_time: endTimeStr,
        activity_date: activityDate,
        category_id: running.categoryId,
        category: categories.find((c) => String(c.id) === String(running.categoryId)) || null,
        isPendingSync: true,
      });

      const result = await logActivity(formData, activityDate);
      if (result.success) {
        setRunning(null);
        syncTimerToBackend(null);
        onActivityLogged(result.data || undefined);
      } else {
        setError("Couldn't save that session. Your timer is still running, so try Stop again.");
      }
    } catch (e) {
      console.error('Failed to save activity:', e);
      setError("Couldn't save that session. Your timer is still running, so try Stop again.");
    } finally {
      setIsSaving(false);
    }
  }, [running, isSaving, selectedDate, addOptimisticActivity, onActivityLogged, categories]);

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
      className="rounded-3xl bg-surface p-5 shadow-[inset_0_0_0_1px_var(--line)]"
    >
      {running ? (
        <div className="flex flex-col items-center py-2 text-center">
          <div className="flex items-center gap-2 text-sm font-semibold text-ink-muted">
            <motion.span
              className="h-2.5 w-2.5 rounded-full bg-accent"
              animate={{ scale: [1, 1.5, 1], opacity: [1, 0.45, 1] }}
              transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
              aria-hidden="true"
            />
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

          <Button size="lg" className="mt-5 h-16 w-full rounded-2xl text-lg" onClick={handleStart} disabled={!selected}>
            <Play className="!size-5 fill-current" aria-hidden="true" />
            {selected && selected.name.toLowerCase() !== 'study' ? `Start ${selected.name}` : 'Start studying'}
          </Button>
        </>
      )}

      {error && (
        <p role="alert" className="mt-3 text-center text-sm text-warning">
          {error}
        </p>
      )}

      <div className="mt-2 flex justify-center">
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
