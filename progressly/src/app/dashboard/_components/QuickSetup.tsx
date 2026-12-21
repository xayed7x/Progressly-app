'use client';

import { useEffect, useState } from 'react';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { SubjectPicker } from './SubjectPicker';
import { HoursStepper } from './HoursStepper';
import { quickSetupRequest } from '@/hooks/useStudy';
import { DEFAULT_QUICK_SUBJECTS, type SetupPrefill } from '@/lib/study';
import { TIMER_CHANGED_EVENT } from './FocusTimer';
import type { ChallengeView } from '@/lib/types';

interface QuickSetupProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Used as the name buddies see. */
  displayName: string;
  /** Called after the plan exists; the parent refreshes its data. */
  onDone: (challenge: ChallengeView | null) => Promise<void> | void;
  onAdvanced: () => void;
  /** Starting values (existing users: taken from their current plan). */
  initial?: SetupPrefill;
  /**
   * 'attach'  = save the study profile onto the current challenge (no new sprint).
   * 'new'     = start a fresh 100-day sprint, retiring the current one.
   * 'default' = first-time setup (creates a sprint when none is active).
   */
  mode?: 'default' | 'attach' | 'new';
  /**
   * First run (brand-new user, possibly invited): subjects + daily target + one "Start studying"
   * button. Saves, creates the sprint and starts the timer on the first subject.
   */
  firstRun?: boolean;
  /** Success line shown on top, e.g. "You and Zayed are now study buddies". */
  welcome?: string | null;
}

const BLANK: SetupPrefill = { hours: 6, subjects: DEFAULT_QUICK_SUBJECTS, examDate: '' };

const COPY = {
  default: { title: 'Set up your study plan', cta: 'Start my 100 days', busy: 'Setting up…' },
  attach: { title: 'Set up your study profile', cta: 'Save my study profile', busy: 'Saving…' },
  new: { title: 'Start a new sprint', cta: 'Start a new 100 days', busy: 'Setting up…' },
} as const;

/** One screen: how long, until when, which subjects. The 100-day sprint is created behind the scenes. */
export function QuickSetup({ open, onOpenChange, displayName, onDone, onAdvanced, initial, mode = 'default', firstRun = false, welcome = null }: QuickSetupProps) {
  const start = initial ?? BLANK;
  const [hours, setHours] = useState(start.hours);
  const [examDate, setExamDate] = useState(start.examDate);
  const [subjects, setSubjects] = useState<string[]>(start.subjects);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Each time the sheet opens, start from the current prefill (the plan may have changed meanwhile).
  useEffect(() => {
    if (!open) return;
    const v = initial ?? BLANK;
    setHours(v.hours);
    setExamDate(v.examDate);
    setSubjects(v.subjects);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const copy = firstRun ? { title: 'Quick setup', cta: 'Start studying', busy: 'Starting…' } : COPY[mode];

  const submit = async () => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await quickSetupRequest({
        daily_hours: hours,
        exam_date: examDate || null,
        subjects,
        display_name: displayName || undefined,
        ...(mode === 'new' ? { new_plan: true } : {}),
        ...(firstRun ? { start_timer: true } : {}),
      });
      // Saved. Close right away and refresh Home in the background: the sheet must never wait on a refresh.
      setSaving(false);
      onOpenChange(false);
      if (res.timer_started) window.dispatchEvent(new Event(TIMER_CHANGED_EVENT));
      // Only hand back a challenge when a NEW one was created; attaching leaves the current one alone.
      void Promise.resolve(onDone(res.created_plan ? res.challenge : null)).catch(() => undefined);
    } catch (e) {
      setSaving(false);
      setError(e instanceof Error ? e.message : 'Could not save your setup. Please try again.');
    }
  };

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title={copy.title}
      description={firstRun ? 'Pick your subjects and a daily target. You can change it later.' : '20 seconds. You can change everything later.'}
    >
      <div className="space-y-6">
        {welcome && (
          <p role="status" className="rounded-xl bg-success/10 px-4 py-3 text-sm font-semibold text-success">
            {welcome}
          </p>
        )}
        <section aria-labelledby="qs-hours">
          <Label id="qs-hours" className="mb-2 block text-sm font-semibold text-ink">
            How much do you want to study each day?
          </Label>
          <HoursStepper hours={hours} onChange={setHours} />
        </section>

        <section aria-labelledby="qs-subjects">
          <Label id="qs-subjects" className="mb-2 block text-sm font-semibold text-ink">
            Your subjects
          </Label>
          <SubjectPicker value={subjects} onChange={setSubjects} />
        </section>

        {!firstRun && (
        <section>
          <Label htmlFor="qs-exam" className="mb-2 block text-sm font-semibold text-ink">
            Exam date <span className="font-normal text-ink-muted">(optional)</span>
          </Label>
          <Input id="qs-exam" type="date" value={examDate} onChange={(e) => setExamDate(e.target.value)} className="bg-surface" />
        </section>
        )}

        {error && (
          <p role="alert" className="rounded-xl bg-warning/10 px-4 py-3 text-sm text-warning">
            {error}
          </p>
        )}

        <div className="space-y-2">
          <Button size="lg" className="w-full" onClick={submit} disabled={saving || subjects.length === 0}>
            {saving ? copy.busy : copy.cta}
          </Button>
          {!firstRun && (
            <button
              type="button"
              onClick={onAdvanced}
              className="flex min-h-[44px] w-full items-center justify-center text-sm font-semibold text-ink-muted hover:text-ink"
            >
              Advanced setup
            </button>
          )}
        </div>
      </div>
    </BottomSheet>
  );
}
