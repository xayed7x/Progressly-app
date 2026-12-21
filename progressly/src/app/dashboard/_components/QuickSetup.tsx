'use client';

import { useState } from 'react';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { SubjectPicker } from './SubjectPicker';
import { HoursStepper } from './HoursStepper';
import { quickSetupRequest } from '@/hooks/useStudy';
import type { ChallengeView } from '@/lib/types';

interface QuickSetupProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Used as the name buddies see. */
  displayName: string;
  /** Called after the plan exists; the parent refreshes its data. */
  onDone: (challenge: ChallengeView | null) => Promise<void> | void;
  onAdvanced: () => void;
}

const DEFAULT_SUBJECTS = ['Physics', 'Chemistry', 'Math'];

/** One screen: how long, until when, which subjects. The 100-day sprint is created behind the scenes. */
export function QuickSetup({ open, onOpenChange, displayName, onDone, onAdvanced }: QuickSetupProps) {
  const [hours, setHours] = useState(6);
  const [examDate, setExamDate] = useState('');
  const [subjects, setSubjects] = useState<string[]>(DEFAULT_SUBJECTS);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      });
      await onDone(res.challenge);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save your setup. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Set up your study plan"
      description="20 seconds. You can change everything later."
    >
      <div className="space-y-6">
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

        <section>
          <Label htmlFor="qs-exam" className="mb-2 block text-sm font-semibold text-ink">
            Exam date <span className="font-normal text-ink-muted">(optional)</span>
          </Label>
          <Input id="qs-exam" type="date" value={examDate} onChange={(e) => setExamDate(e.target.value)} className="bg-surface" />
        </section>

        {error && (
          <p role="alert" className="rounded-xl bg-warning/10 px-4 py-3 text-sm text-warning">
            {error}
          </p>
        )}

        <div className="space-y-2">
          <Button size="lg" className="w-full" onClick={submit} disabled={saving || subjects.length === 0}>
            {saving ? 'Setting up…' : 'Start my 100 days'}
          </Button>
          <button
            type="button"
            onClick={onAdvanced}
            className="flex min-h-[44px] w-full items-center justify-center text-sm font-semibold text-ink-muted hover:text-ink"
          >
            Advanced setup
          </button>
        </div>
      </div>
    </BottomSheet>
  );
}
