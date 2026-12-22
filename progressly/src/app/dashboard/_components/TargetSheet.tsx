'use client';

import { useEffect, useState } from 'react';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { HoursStepper } from './HoursStepper';
import { setDayTargetRequest } from '@/hooks/useStudy';
import { cn } from '@/lib/utils';

export type TargetTab = 'today' | 'tomorrow';

interface TargetSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Tab shown when the sheet opens. */
  initialTab: TargetTab;
  /** The day being lived (the "Today" tab) and the next one. */
  todayDate: string;
  tomorrowDate: string;
  todayMinutes: number;
  tomorrowMinutes: number;
  onSaved: () => Promise<void> | void;
}

const toHours = (minutes: number) => (minutes > 0 ? Math.round((minutes / 60) * 2) / 2 : 6);

/** One sheet for both targets: Today / Tomorrow tabs. */
export function TargetSheet({
  open,
  onOpenChange,
  initialTab,
  todayDate,
  tomorrowDate,
  todayMinutes,
  tomorrowMinutes,
  onSaved,
}: TargetSheetProps) {
  const [tab, setTab] = useState<TargetTab>(initialTab);
  const [hours, setHours] = useState({ today: toHours(todayMinutes), tomorrow: toHours(tomorrowMinutes) });
  const [makeDefault, setMakeDefault] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setHours({ today: toHours(todayMinutes), tomorrow: toHours(tomorrowMinutes) });
      setMakeDefault(false);
      setError(null);
    }
    // Only re-seed when the sheet opens, not while the user is editing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await setDayTargetRequest(tab === 'today' ? todayDate : tomorrowDate, hours[tab], makeDefault);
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
      title="Study target"
      description={tab === 'today' ? 'How long do you want to study today?' : 'Decide now, start strong tomorrow.'}
    >
      <div className="space-y-5">
        <div role="tablist" aria-label="Which day" className="grid grid-cols-2 gap-1 rounded-xl bg-canvas p-1">
          {(['today', 'tomorrow'] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={cn(
                'min-h-[44px] rounded-lg text-sm font-semibold capitalize transition-colors',
                tab === t ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
              )}
            >
              {t}
            </button>
          ))}
        </div>
        <HoursStepper hours={hours[tab]} onChange={(h) => setHours((prev) => ({ ...prev, [tab]: h }))} min={0} label="Study hours" />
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
          {saving ? 'Saving…' : `Save ${tab}'s target`}
        </Button>
      </div>
    </BottomSheet>
  );
}
