'use client';

import { useEffect, useState } from 'react';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { HoursStepper } from './HoursStepper';
import { setDayTargetRequest } from '@/hooks/useStudy';

interface TargetSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 'today' edits the day being lived; 'tomorrow' the next one. */
  which: 'today' | 'tomorrow';
  date: string;
  currentMinutes: number;
  onSaved: () => Promise<void> | void;
}

export function TargetSheet({ open, onOpenChange, which, date, currentMinutes, onSaved }: TargetSheetProps) {
  const [hours, setHours] = useState(currentMinutes > 0 ? currentMinutes / 60 : 6);
  const [makeDefault, setMakeDefault] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setHours(currentMinutes > 0 ? Math.round((currentMinutes / 60) * 2) / 2 : 6);
      setMakeDefault(false);
      setError(null);
    }
  }, [open, currentMinutes]);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await setDayTargetRequest(date, hours, makeDefault);
      await onSaved();
      onOpenChange(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the target.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title={which === 'today' ? "Today's target" : "Tomorrow's target"}
      description={which === 'today' ? 'How long do you want to study today?' : 'Decide now, start strong tomorrow.'}
    >
      <div className="space-y-5">
        <HoursStepper hours={hours} onChange={setHours} min={0} label="Study hours" />
        <label className="flex min-h-[44px] items-center gap-3 text-sm text-ink">
          <input
            type="checkbox"
            checked={makeDefault}
            onChange={(e) => setMakeDefault(e.target.checked)}
            className="h-5 w-5 accent-[rgb(var(--accent))]"
          />
          Use this as my usual daily target
        </label>
        {error && (
          <p role="alert" className="rounded-xl bg-warning/10 px-4 py-3 text-sm text-warning">
            {error}
          </p>
        )}
        <Button size="lg" className="w-full" onClick={save} disabled={saving}>
          {saving ? 'Saving…' : 'Save target'}
        </Button>
      </div>
    </BottomSheet>
  );
}
